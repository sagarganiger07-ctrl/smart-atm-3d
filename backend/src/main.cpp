#ifndef _WIN32_WINNT
#define _WIN32_WINNT 0x0601
#endif

#include <winsock2.h>
#include <ws2tcpip.h>

#include <algorithm>
#include <cassert>
#include <cctype>
#include <chrono>
#include <ctime>
#include <iomanip>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

#include "atm_algorithm.hpp"
#include "json_util.hpp"

struct TransactionRecord {
    int id;
    std::string timestamp;
    long long amount;
    bool success;
    long long total_notes;
    std::string message;
    std::string greedy_status;
    long long greedy_notes;
    double execution_time_us;
    std::vector<long long> denominations;
    std::vector<long long> dispensed;
};

struct ATMState {
    std::string active_preset = "default";
    std::vector<long long> denominations = {500, 200, 100, 50};
    std::vector<long long> stock = {140, 100, 100, 100};
    std::vector<long long> max_capacity = {200, 200, 200, 200};
    long long account_balance = 100000;
    std::string valid_pin = "1234";
    int failed_pin_attempts = 0;
    bool card_locked = false;
    int next_tx_id = 1001;
    std::vector<TransactionRecord> history;
    atm::DPResult last_result;
    bool has_last_result = false;
};

static std::string current_timestamp() {
    std::time_t now = std::time(nullptr);
    std::tm* tm_info = std::localtime(&now);
    std::ostringstream oss;
    if (tm_info) {
        oss << std::put_time(tm_info, "%H:%M:%S");
    } else {
        oss << "00:00:00";
    }
    return oss.str();
}

static long long compute_total_cash(const std::vector<long long>& D, const std::vector<long long>& C) {
    long long total = 0;
    for (size_t i = 0; i < D.size() && i < C.size(); ++i) {
        total += D[i] * C[i];
    }
    return total;
}

static void apply_preset(ATMState& state, const std::string& preset) {
    state.active_preset = preset;
    if (preset == "pdf_worked_example") {
        // Section 6 of PDF: {500: 2, 200: 5, 100: 10, 50: 10}, W = 1250
        state.denominations = {500, 200, 100, 50};
        state.stock = {2, 5, 10, 10};
        state.max_capacity = {20, 20, 20, 20};
    } else if (preset == "pdf_greedy_trap") {
        // Section 3 of PDF: {500: 1, 200: 3, 100: 0}, W = 600
        state.denominations = {500, 200, 100};
        state.stock = {1, 3, 0};
        state.max_capacity = {20, 20, 20};
    } else if (preset == "suboptimal_greedy") {
        // Custom scenario where Greedy succeeds with MORE notes than DP:
        // {500: 1, 400: 2, 100: 3}, W = 800 -> Greedy: 500 + 3*100 (4 notes), DP: 2*400 (2 notes)
        state.denominations = {500, 400, 100};
        state.stock = {1, 2, 3};
        state.max_capacity = {20, 20, 20};
    } else {
        state.active_preset = "default";
        state.denominations = {500, 200, 100, 50};
        state.stock = {140, 100, 100, 100};
        state.max_capacity = {200, 200, 200, 200};
    }
    state.card_locked = false;
    state.failed_pin_attempts = 0;
}

static std::string serialize_dp_result(const atm::DPResult& r) {
    std::ostringstream oss;
    oss << "{";
    oss << "\"success\":" << (r.success ? "true" : "false") << ",";
    oss << "\"flowStage\":" << json::str(r.flow_stage) << ",";
    oss << "\"errorType\":" << json::str(r.error_type) << ",";
    oss << "\"message\":" << json::str(r.message) << ",";
    oss << "\"requestedAmount\":" << r.requested_amount << ",";
    oss << "\"gcdUnit\":" << r.gcd_unit << ",";
    oss << "\"wScaled\":" << r.w_scaled << ",";
    oss << "\"totalCashBefore\":" << r.total_cash_before << ",";
    oss << "\"totalCashAfter\":" << r.total_cash_after << ",";
    oss << "\"totalNotesDispensed\":" << r.total_notes_dispensed << ",";
    oss << "\"bundleCountS\":" << r.bundle_count_S << ",";
    oss << "\"dpOperations\":" << r.dp_operations << ",";
    oss << "\"executionTimeUs\":" << std::fixed << std::setprecision(2) << r.execution_time_us << ",";
    oss << "\"denominations\":" << json::int_array(r.denominations) << ",";
    oss << "\"stockBefore\":" << json::int_array(r.stock_before) << ",";
    oss << "\"stockAfter\":" << json::int_array(r.stock_after) << ",";
    oss << "\"dispensed\":" << json::int_array(r.dispensed) << ",";

    // Bundles
    oss << "\"bundles\":[";
    for (size_t i = 0; i < r.bundles.size(); ++i) {
        if (i > 0) oss << ",";
        oss << "{\"index\":" << i
            << ",\"denomIdx\":" << r.bundles[i].denom_idx
            << ",\"denomVal\":" << r.bundles[i].denom_val
            << ",\"count\":" << r.bundles[i].count
            << ",\"scaledVal\":" << r.bundles[i].scaled_val << "}";
    }
    oss << "],";

    // Backtrack steps
    oss << "\"backtrackSteps\":[";
    for (size_t i = 0; i < r.backtrack_steps.size(); ++i) {
        if (i > 0) oss << ",";
        const auto& s = r.backtrack_steps[i];
        oss << "{\"fromScaled\":" << s.from_scaled
            << ",\"toScaled\":" << s.to_scaled
            << ",\"fromAmount\":" << s.from_amount
            << ",\"toAmount\":" << s.to_amount
            << ",\"bundleIdx\":" << s.bundle_idx
            << ",\"denomIdx\":" << s.denom_idx
            << ",\"denomVal\":" << s.denom_val
            << ",\"notesTaken\":" << s.notes_taken << "}";
    }
    oss << "],";

    // Sampled DP table
    oss << "\"dpSampleAmounts\":" << json::int_array(r.dp_sample_amounts) << ",";
    oss << "\"dpSampleBest\":" << json::int_array(r.dp_sample_best) << ",";

    // Greedy result
    oss << "\"greedy\":{";
    oss << "\"success\":" << (r.greedy.success ? "true" : "false") << ",";
    oss << "\"status\":" << json::str(r.greedy.status) << ",";
    oss << "\"message\":" << json::str(r.greedy.message) << ",";
    oss << "\"totalNotes\":" << r.greedy.total_notes << ",";
    oss << "\"remainder\":" << r.greedy.remainder << ",";
    oss << "\"dispensed\":" << json::int_array(r.greedy.dispensed);
    oss << "}";

    oss << "}";
    return oss.str();
}

static std::string serialize_state(const ATMState& state) {
    std::ostringstream oss;
    oss << "{";
    oss << "\"backend\":\"C++14 WinSock2 Engine\",";
    oss << "\"activePreset\":" << json::str(state.active_preset) << ",";
    oss << "\"denominations\":" << json::int_array(state.denominations) << ",";
    oss << "\"stock\":" << json::int_array(state.stock) << ",";
    oss << "\"maxCapacity\":" << json::int_array(state.max_capacity) << ",";
    oss << "\"totalCash\":" << compute_total_cash(state.denominations, state.stock) << ",";
    oss << "\"gcdUnit\":" << atm::calc_array_gcd(state.denominations) << ",";
    oss << "\"accountBalance\":" << state.account_balance << ",";
    oss << "\"cardLocked\":" << (state.card_locked ? "true" : "false") << ",";
    oss << "\"failedPinAttempts\":" << state.failed_pin_attempts << ",";

    oss << "\"history\":[";
    for (size_t i = 0; i < state.history.size(); ++i) {
        if (i > 0) oss << ",";
        const auto& tx = state.history[i];
        oss << "{\"id\":" << tx.id
            << ",\"timestamp\":" << json::str(tx.timestamp)
            << ",\"amount\":" << tx.amount
            << ",\"success\":" << (tx.success ? "true" : "false")
            << ",\"totalNotes\":" << tx.total_notes
            << ",\"message\":" << json::str(tx.message)
            << ",\"greedyStatus\":" << json::str(tx.greedy_status)
            << ",\"greedyNotes\":" << tx.greedy_notes
            << ",\"executionTimeUs\":" << std::fixed << std::setprecision(2) << tx.execution_time_us
            << ",\"denominations\":" << json::int_array(tx.denominations)
            << ",\"dispensed\":" << json::int_array(tx.dispensed) << "}";
    }
    oss << "],";

    oss << "\"lastResult\":";
    if (state.has_last_result) {
        oss << serialize_dp_result(state.last_result);
    } else {
        oss << "null";
    }
    oss << "}";
    return oss.str();
}

static void run_unit_tests() {
    std::cout << "[C++ Unit Tests] Verifying Bounded DP with Binary Splitting against PDF...\n";

    // Test 1: PDF Section 3 Greedy Failure Case
    {
        std::vector<long long> D = {500, 200, 100};
        std::vector<long long> C = {1, 3, 0};
        auto res = atm::dispense_notes(600, D, C, true);
        assert(res.success == true);
        assert(res.total_notes_dispensed == 3);
        assert(res.dispensed[0] == 0 && res.dispensed[1] == 3 && res.dispensed[2] == 0);
        assert(res.greedy.success == false);
        assert(res.greedy.remainder == 100);
        assert(C[0] == 1 && C[1] == 0 && C[2] == 0);
        std::cout << "  PASS Test 1: PDF Section 3 Greedy Failure (W=600 -> 3x200, Greedy fails rem=100)\n";
    }

    // Test 2: PDF Section 6 Worked Example
    {
        std::vector<long long> D = {500, 200, 100, 50};
        std::vector<long long> C = {2, 5, 10, 10};
        auto res = atm::dispense_notes(1250, D, C, true);
        assert(res.success == true);
        assert(res.gcd_unit == 50);
        assert(res.w_scaled == 25);
        assert(res.total_notes_dispensed == 4);
        assert(res.dispensed[0] == 2 && res.dispensed[1] == 1 && res.dispensed[2] == 0 && res.dispensed[3] == 1);
        assert(C[0] == 0 && C[1] == 4 && C[2] == 10 && C[3] == 9);
        std::cout << "  PASS Test 2: PDF Section 6 Worked Example (W=1250 -> 2x500 + 1x200 + 1x50 = 4 notes)\n";
    }

    // Test 3: Invalid GCD multiple
    {
        std::vector<long long> D = {500, 200, 100, 50};
        std::vector<long long> C = {2, 5, 10, 10};
        auto res = atm::dispense_notes(125, D, C, true);
        assert(res.success == false);
        assert(res.error_type == "INVALID_AMOUNT");
        std::cout << "  PASS Test 3: Invalid Amount (W=125 not multiple of GCD=50)\n";
    }

    // Test 4: Impossible Exact Dispense (even though W <= total_cash and W % g == 0)
    {
        std::vector<long long> D = {500, 200};
        std::vector<long long> C = {1, 1};
        auto res = atm::dispense_notes(300, D, C, true);
        assert(res.success == false);
        assert(res.error_type == "CANNOT_DISPENSE");
        std::cout << "  PASS Test 4: Impossible Exact Amount (W=300 from {500:1, 200:1})\n";
    }

    // Test 5: Suboptimal Greedy vs Optimal DP
    {
        std::vector<long long> D = {500, 400, 100};
        std::vector<long long> C = {1, 2, 3};
        auto res = atm::dispense_notes(800, D, C, true);
        assert(res.success == true);
        assert(res.total_notes_dispensed == 2);
        assert(res.greedy.success == true);
        assert(res.greedy.total_notes == 4);
        assert(res.greedy.status == "SUBOPTIMAL");
        std::cout << "  PASS Test 5: Suboptimal Greedy (Greedy=4 notes vs DP=2 notes for W=800)\n";
    }

    std::cout << "[C++ Unit Tests] All 5 tests passed!\n";
}

static std::string make_http_response(int status_code, const std::string& status_text, const std::string& body) {
    std::ostringstream oss;
    oss << "HTTP/1.1 " << status_code << " " << status_text << "\r\n"
        << "Content-Type: application/json; charset=utf-8\r\n"
        << "Access-Control-Allow-Origin: *\r\n"
        << "Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n"
        << "Access-Control-Allow-Headers: Content-Type\r\n"
        << "Content-Length: " << body.size() << "\r\n"
        << "Connection: close\r\n\r\n"
        << body;
    return oss.str();
}

static std::string handle_request(
    const std::string& method,
    const std::string& path,
    const std::string& body,
    ATMState& state,
    int& status_code,
    std::string& status_text
) {
    status_code = 200;
    status_text = "OK";

    if (method == "OPTIONS") {
        return "{}";
    }

    if (method == "GET" && path == "/api/health") {
        return "{\"status\":\"ok\",\"engine\":\"C++14 Bounded DP ATM Server\"}";
    }

    if (method == "GET" && path == "/api/state") {
        return serialize_state(state);
    }

    if (method == "POST" && path == "/api/verify-pin") {
        std::string pin;
        if (!json::get_string(body, "pin", pin)) {
            status_code = 400;
            status_text = "Bad Request";
            return "{\"valid\":false,\"message\":\"PIN required\"}";
        }
        if (state.card_locked) {
            return "{\"valid\":false,\"locked\":true,\"attemptsLeft\":0,\"message\":\"Card locked after 3 invalid attempts. Reset session.\"}";
        }
        if (pin == state.valid_pin) {
            state.failed_pin_attempts = 0;
            return "{\"valid\":true,\"locked\":false,\"attemptsLeft\":3,\"message\":\"PIN verified\"}";
        }
        state.failed_pin_attempts++;
        if (state.failed_pin_attempts >= 3) {
            state.card_locked = true;
            return "{\"valid\":false,\"locked\":true,\"attemptsLeft\":0,\"message\":\"3 incorrect attempts. Card locked for security.\"}";
        }
        std::ostringstream oss;
        oss << "{\"valid\":false,\"locked\":false,\"attemptsLeft\":"
            << (3 - state.failed_pin_attempts)
            << ",\"message\":\"Incorrect PIN. Try 1234.\"}";
        return oss.str();
    }

    if (method == "POST" && path == "/api/change-pin") {
        std::string new_pin;
        if (!json::get_string(body, "newPin", new_pin) || new_pin.size() != 4) {
            status_code = 400;
            status_text = "Bad Request";
            return "{\"success\":false,\"message\":\"New PIN must be exactly 4 digits.\"}";
        }
        for (char c : new_pin) {
            if (!std::isdigit(static_cast<unsigned char>(c))) {
                status_code = 400;
                status_text = "Bad Request";
                return "{\"success\":false,\"message\":\"PIN must contain only digits 0-9.\"}";
            }
        }
        state.valid_pin = new_pin;
        state.failed_pin_attempts = 0;
        return "{\"success\":true,\"message\":\"PIN updated in C++ security module.\"}";
    }

    if (method == "POST" && path == "/api/unlock-card") {
        state.card_locked = false;
        state.failed_pin_attempts = 0;
        return serialize_state(state);
    }

    if (method == "POST" && path == "/api/dispense") {
        long long amount = 0;
        if (!json::get_long(body, "amount", amount)) {
            status_code = 400;
            status_text = "Bad Request";
            return "{\"error\":\"Missing or invalid 'amount'\"}";
        }
        bool commit = true;
        json::get_bool(body, "commit", commit);

        // Optional temporary denominations/stock override for simulation lab
        std::vector<long long> custom_D;
        std::vector<long long> custom_C;
        bool has_custom_D = json::get_long_array(body, "denominations", custom_D);
        bool has_custom_C = json::get_long_array(body, "stock", custom_C);

        atm::DPResult res;
        if (has_custom_D && has_custom_C && custom_D.size() == custom_C.size() && !custom_D.empty()) {
            std::vector<long long> temp_C = custom_C;
            res = atm::dispense_notes(amount, custom_D, temp_C, false);
        } else {
            if (commit && amount > state.account_balance) {
                res = atm::dispense_notes(amount, state.denominations, state.stock, false);
                res.success = false;
                res.flow_stage = "INVALID_AMOUNT";
                res.error_type = "INSUFFICIENT_BALANCE";
                res.message = "Insufficient account balance (Available: " +
                              std::to_string(state.account_balance) + ").";
            } else {
                res = atm::dispense_notes(amount, state.denominations, state.stock, commit);
                if (commit && res.success) {
                    state.account_balance -= amount;
                }
            }
        }

        state.last_result = res;
        state.has_last_result = true;

        if (commit && !(has_custom_D && has_custom_C)) {
            TransactionRecord tx;
            tx.id = state.next_tx_id++;
            tx.timestamp = current_timestamp();
            tx.amount = amount;
            tx.success = res.success;
            tx.total_notes = res.total_notes_dispensed;
            tx.message = res.message;
            tx.greedy_status = res.greedy.status;
            tx.greedy_notes = res.greedy.total_notes;
            tx.execution_time_us = res.execution_time_us;
            tx.denominations = res.denominations;
            tx.dispensed = res.dispensed;
            state.history.insert(state.history.begin(), tx);
            if (state.history.size() > 30) {
                state.history.pop_back();
            }
        }

        std::ostringstream oss;
        oss << "{\"result\":" << serialize_dp_result(res)
            << ",\"state\":" << serialize_state(state) << "}";
        return oss.str();
    }

    if (method == "POST" && path == "/api/refill") {
        std::vector<long long> new_D;
        std::vector<long long> new_C;
        bool has_D = json::get_long_array(body, "denominations", new_D);
        bool has_C = json::get_long_array(body, "stock", new_C);

        if (has_D && has_C) {
            if (new_D.empty() || new_D.size() != new_C.size() || new_D.size() > 8) {
                status_code = 400;
                status_text = "Bad Request";
                return "{\"error\":\"Invalid denominations or stock arrays (1-8 cartridges)\"}";
            }
            for (size_t i = 0; i < new_D.size(); ++i) {
                if (new_D[i] <= 0 || new_C[i] < 0) {
                    status_code = 400;
                    status_text = "Bad Request";
                    return "{\"error\":\"Denominations must be > 0 and stock >= 0\"}";
                }
            }
            state.denominations = new_D;
            state.stock = new_C;
            state.max_capacity.assign(new_D.size(), 50);
            for (size_t i = 0; i < new_C.size(); ++i) {
                if (new_C[i] > state.max_capacity[i]) {
                    state.max_capacity[i] = new_C[i];
                }
            }
            state.active_preset = "custom";
        } else if (has_C) {
            if (new_C.size() != state.denominations.size()) {
                status_code = 400;
                status_text = "Bad Request";
                return "{\"error\":\"Stock array length must match current denominations\"}";
            }
            for (size_t i = 0; i < new_C.size(); ++i) {
                if (new_C[i] < 0) new_C[i] = 0;
                if (new_C[i] > state.max_capacity[i]) {
                    state.max_capacity[i] = new_C[i];
                }
            }
            state.stock = new_C;
        } else {
            // Full refill to max capacity
            state.stock = state.max_capacity;
        }

        return serialize_state(state);
    }

    if (method == "POST" && path == "/api/preset") {
        std::string preset = "default";
        json::get_string(body, "preset", preset);
        apply_preset(state, preset);
        state.has_last_result = false;
        return serialize_state(state);
    }

    if (method == "POST" && path == "/api/reset") {
        state = ATMState();
        apply_preset(state, "default");
        return serialize_state(state);
    }

    status_code = 404;
    status_text = "Not Found";
    return "{\"error\":\"Endpoint not found\"}";
}

static bool recv_http_request(SOCKET client, std::string& method, std::string& path, std::string& body) {
    std::string raw;
    char buf[4096];
    size_t header_end = std::string::npos;

    while (header_end == std::string::npos) {
        int bytes = recv(client, buf, sizeof(buf), 0);
        if (bytes <= 0) return false;
        raw.append(buf, bytes);
        header_end = raw.find("\r\n\r\n");
        if (raw.size() > 1048576) return false;
    }

    std::string headers = raw.substr(0, header_end);
    body = raw.substr(header_end + 4);

    // Parse request line
    size_t line_end = headers.find("\r\n");
    std::string req_line = (line_end == std::string::npos) ? headers : headers.substr(0, line_end);
    std::istringstream iss(req_line);
    std::string full_path;
    iss >> method >> full_path;
    if (method.empty() || full_path.empty()) return false;

    size_t qpos = full_path.find('?');
    path = (qpos == std::string::npos) ? full_path : full_path.substr(0, qpos);

    // Find Content-Length (case-insensitive)
    size_t content_length = 0;
    std::string lower_headers = headers;
    for (char& c : lower_headers) c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
    size_t cl_pos = lower_headers.find("content-length:");
    if (cl_pos != std::string::npos) {
        size_t val_start = cl_pos + 15;
        while (val_start < lower_headers.size() && lower_headers[val_start] == ' ') ++val_start;
        size_t val_end = lower_headers.find("\r\n", val_start);
        try {
            content_length = static_cast<size_t>(std::stoul(lower_headers.substr(val_start, val_end - val_start)));
        } catch (...) {
            content_length = 0;
        }
    }

    while (body.size() < content_length) {
        int bytes = recv(client, buf, sizeof(buf), 0);
        if (bytes <= 0) break;
        body.append(buf, bytes);
    }
    if (body.size() > content_length && content_length > 0) {
        body.resize(content_length);
    }
    return true;
}

int main(int argc, char* argv[]) {
    int port = 8080;
    for (int i = 1; i < argc; ++i) {
        std::string arg = argv[i];
        if (arg == "--test") {
            run_unit_tests();
            return 0;
        } else if (arg == "--port" && i + 1 < argc) {
            port = std::stoi(argv[++i]);
        }
    }

    WSADATA wsa_data;
    if (WSAStartup(MAKEWORD(2, 2), &wsa_data) != 0) {
        std::cerr << "WSAStartup failed\n";
        return 1;
    }

    SOCKET server_socket = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
    if (server_socket == INVALID_SOCKET) {
        std::cerr << "Socket creation failed\n";
        WSACleanup();
        return 1;
    }

    int opt = 1;
    setsockopt(server_socket, SOL_SOCKET, SO_REUSEADDR, reinterpret_cast<const char*>(&opt), sizeof(opt));

    sockaddr_in addr{};
    addr.sin_family = AF_INET;
    addr.sin_addr.s_addr = inet_addr("127.0.0.1");
    addr.sin_port = htons(static_cast<u_short>(port));

    if (bind(server_socket, reinterpret_cast<sockaddr*>(&addr), sizeof(addr)) == SOCKET_ERROR) {
        std::cerr << "Bind failed on port " << port << " (error " << WSAGetLastError() << ")\n";
        closesocket(server_socket);
        WSACleanup();
        return 1;
    }

    if (listen(server_socket, SOMAXCONN) == SOCKET_ERROR) {
        std::cerr << "Listen failed\n";
        closesocket(server_socket);
        WSACleanup();
        return 1;
    }

    ATMState state;
    apply_preset(state, "default");

    std::cout << "[Smart ATM C++ Engine] Listening on http://127.0.0.1:" << port << std::endl;

    while (true) {
        SOCKET client = accept(server_socket, nullptr, nullptr);
        if (client == INVALID_SOCKET) continue;

        DWORD timeout = 3000;
        setsockopt(client, SOL_SOCKET, SO_RCVTIMEO, reinterpret_cast<const char*>(&timeout), sizeof(timeout));

        std::string method, path, body;
        if (recv_http_request(client, method, path, body)) {
            int code = 200;
            std::string status_text = "OK";
            std::string resp_body = handle_request(method, path, body, state, code, status_text);
            std::string http_resp = make_http_response(code, status_text, resp_body);
            send(client, http_resp.c_str(), static_cast<int>(http_resp.size()), 0);
        }

        closesocket(client);
    }

    closesocket(server_socket);
    WSACleanup();
    return 0;
}
