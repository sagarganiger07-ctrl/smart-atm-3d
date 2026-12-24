#ifndef ATM_ALGORITHM_HPP
#define ATM_ALGORITHM_HPP

#include <algorithm>
#include <chrono>
#include <cstdint>
#include <limits>
#include <string>
#include <vector>
#ifdef _WIN32
#include <windows.h>
#endif

namespace atm {

struct Bundle {
    int denom_idx;
    long long denom_val;
    long long count;
    long long scaled_val;
};

struct BacktrackStep {
    long long from_scaled;
    long long to_scaled;
    long long from_amount;
    long long to_amount;
    int bundle_idx;
    int denom_idx;
    long long denom_val;
    long long notes_taken;
};

struct GreedyResult {
    bool success = false;
    std::string status; // "OPTIMAL", "SUBOPTIMAL", "FAILED"
    std::string message;
    long long total_notes = 0;
    long long remainder = 0;
    std::vector<long long> dispensed;
};

struct DPResult {
    bool success = false;
    std::string flow_stage; // "INVALID_AMOUNT", "IMPOSSIBLE", "OPTIMAL_DISPENSE"
    std::string error_type; // "", "INVALID_AMOUNT", "CANNOT_DISPENSE"
    std::string message;

    long long requested_amount = 0;
    long long gcd_unit = 1;
    long long w_scaled = 0;
    long long total_cash_before = 0;
    long long total_cash_after = 0;
    long long total_notes_dispensed = 0;
    long long bundle_count_S = 0;
    long long dp_operations = 0;
    double execution_time_us = 0.0;

    std::vector<long long> denominations;
    std::vector<long long> stock_before;
    std::vector<long long> stock_after;
    std::vector<long long> dispensed;
    std::vector<Bundle> bundles;
    std::vector<BacktrackStep> backtrack_steps;
    std::vector<long long> dp_sample_amounts;
    std::vector<long long> dp_sample_best;
    GreedyResult greedy;
};

inline long long calc_gcd(long long a, long long b) {
    if (a < 0) a = -a;
    if (b < 0) b = -b;
    while (b != 0) {
        long long t = a % b;
        a = b;
        b = t;
    }
    return a == 0 ? 1 : a;
}

inline long long calc_array_gcd(const std::vector<long long>& D) {
    if (D.empty()) return 1;
    long long g = D[0];
    for (size_t i = 1; i < D.size(); ++i) {
        g = calc_gcd(g, D[i]);
    }
    return g == 0 ? 1 : g;
}

inline GreedyResult run_greedy(
    long long W,
    const std::vector<long long>& D,
    const std::vector<long long>& C
) {
    GreedyResult res;
    size_t k = D.size();
    res.dispensed.assign(k, 0);

    if (W <= 0) {
        res.success = false;
        res.status = "FAILED";
        res.message = "Invalid amount (W <= 0)";
        res.remainder = W;
        return res;
    }

    // Sort indices by denomination descending
    std::vector<size_t> order(k);
    for (size_t i = 0; i < k; ++i) order[i] = i;
    std::sort(order.begin(), order.end(), [&](size_t a, size_t b) {
        return D[a] > D[b];
    });

    long long rem = W;
    for (size_t idx : order) {
        if (D[idx] <= 0 || C[idx] <= 0) continue;
        long long can_take = std::min(C[idx], rem / D[idx]);
        res.dispensed[idx] = can_take;
        res.total_notes += can_take;
        rem -= can_take * D[idx];
    }

    res.remainder = rem;
    if (rem == 0) {
        res.success = true;
        res.status = "SUCCEEDED";
        res.message = "Greedy formed exact amount";
    } else {
        res.success = false;
        res.status = "FAILED";
        res.message = "Greedy stuck with remainder " + std::to_string(rem);
    }
    return res;
}

inline DPResult dispense_notes(
    long long W,
    const std::vector<long long>& D,
    std::vector<long long>& C,
    bool commit_stock = true
) {
    #ifdef _WIN32
    LARGE_INTEGER qpc_freq, qpc_start, qpc_end;
    QueryPerformanceFrequency(&qpc_freq);
    QueryPerformanceCounter(&qpc_start);
    #else
    auto start_time = std::chrono::high_resolution_clock::now();
    #endif

    DPResult res;
    size_t k = D.size();
    res.requested_amount = W;
    res.denominations = D;
    res.stock_before = C;
    res.stock_after = C;
    res.dispensed.assign(k, 0);

    if (k == 0 || C.size() != k) {
        res.success = false;
        res.flow_stage = "INVALID_AMOUNT";
        res.error_type = "INVALID_AMOUNT";
        res.message = "Invalid ATM cartridge configuration";
        return res;
    }

    long long g = calc_array_gcd(D);
    res.gcd_unit = g;

    long long total_cash = 0;
    for (size_t i = 0; i < k; ++i) {
        if (D[i] > 0 && C[i] > 0) {
            total_cash += D[i] * C[i];
        }
    }
    res.total_cash_before = total_cash;
    res.total_cash_after = total_cash;

    // Run greedy comparison first (non-mutating)
    res.greedy = run_greedy(W, D, C);

    // Step 1: Validity check per PDF pseudocode
    if (W <= 0) {
        res.success = false;
        res.flow_stage = "INVALID_AMOUNT";
        res.error_type = "INVALID_AMOUNT";
        res.message = "Invalid Amount: Withdrawal amount must be positive (W > 0).";
        return res;
    }
    if (W % g != 0) {
        res.success = false;
        res.flow_stage = "INVALID_AMOUNT";
        res.error_type = "INVALID_AMOUNT";
        res.message = "Invalid Amount: " + std::to_string(W) +
                      " is not a multiple of GCD(" + std::to_string(g) + ").";
        return res;
    }
    if (W > total_cash) {
        res.success = false;
        res.flow_stage = "INVALID_AMOUNT";
        res.error_type = "INVALID_AMOUNT";
        res.message = "Invalid Amount: Requested " + std::to_string(W) +
                      " exceeds total ATM vault cash (" + std::to_string(total_cash) + ").";
        return res;
    }

    long long W_scaled = W / g;
    res.w_scaled = W_scaled;

    // Safety cap against absurdly huge DP tables
    if (W_scaled > 2000000) {
        res.success = false;
        res.flow_stage = "INVALID_AMOUNT";
        res.error_type = "INVALID_AMOUNT";
        res.message = "Amount exceeds single-transaction DP memory limit.";
        return res;
    }

    // Step 2: Binary Splitting of bounded cartridge counts
    std::vector<Bundle> bundles;
    for (size_t i = 0; i < k; ++i) {
        long long rem = C[i];
        long long power = 1;
        long long d_scaled = D[i] / g;
        while (rem > 0) {
            long long take = std::min(power, rem);
            bundles.push_back(Bundle{
                static_cast<int>(i),
                D[i],
                take,
                take * d_scaled
            });
            rem -= take;
            power *= 2;
        }
    }
    res.bundles = bundles;
    res.bundle_count_S = static_cast<long long>(bundles.size());

    // Step 3: 0-1 DP State Transition
    const long long INF = std::numeric_limits<long long>::max() / 4;
    std::vector<long long> best(static_cast<size_t>(W_scaled + 1), INF);
    std::vector<int> choice(static_cast<size_t>(W_scaled + 1), -1);
    best[0] = 0;

    long long ops = 0;
    for (size_t b_idx = 0; b_idx < bundles.size(); ++b_idx) {
        long long m = bundles[b_idx].count;
        long long val = bundles[b_idx].scaled_val;
        if (val > W_scaled) continue;
        for (long long a = W_scaled; a >= val; --a) {
            ++ops;
            if (best[static_cast<size_t>(a - val)] != INF &&
                best[static_cast<size_t>(a - val)] + m < best[static_cast<size_t>(a)]) {
                best[static_cast<size_t>(a)] = best[static_cast<size_t>(a - val)] + m;
                choice[static_cast<size_t>(a)] = static_cast<int>(b_idx);
            }
        }
    }
    res.dp_operations = ops;

    // Sample up to 36 points from best[] for UI visualization
    long long step = std::max(1LL, W_scaled / 32);
    for (long long a = 0; a <= W_scaled; a += step) {
        res.dp_sample_amounts.push_back(a * g);
        res.dp_sample_best.push_back(best[static_cast<size_t>(a)] >= INF ? -1 : best[static_cast<size_t>(a)]);
    }
    if (res.dp_sample_amounts.empty() || res.dp_sample_amounts.back() != W) {
        res.dp_sample_amounts.push_back(W);
        res.dp_sample_best.push_back(best[static_cast<size_t>(W_scaled)] >= INF ? -1 : best[static_cast<size_t>(W_scaled)]);
    }

    #ifdef _WIN32
    QueryPerformanceCounter(&qpc_end);
    res.execution_time_us =
        static_cast<double>(qpc_end.QuadPart - qpc_start.QuadPart) * 1000000.0 /
        static_cast<double>(qpc_freq.QuadPart);
    #else
    auto end_time = std::chrono::high_resolution_clock::now();
    res.execution_time_us =
        std::chrono::duration<double, std::micro>(end_time - start_time).count();
    #endif

    // Step 4: Check feasibility & Backtrack
    if (best[static_cast<size_t>(W_scaled)] >= INF) {
        res.success = false;
        res.flow_stage = "IMPOSSIBLE";
        res.error_type = "CANNOT_DISPENSE";
        res.message = "Cannot Dispense Exact Amount: Remaining denominations cannot form " +
                      std::to_string(W) + ".";
        return res;
    }

    long long curr = W_scaled;
    while (curr > 0) {
        int b_idx = choice[static_cast<size_t>(curr)];
        if (b_idx < 0) break;
        const Bundle& b = bundles[static_cast<size_t>(b_idx)];
        long long next_curr = curr - b.scaled_val;
        res.dispensed[static_cast<size_t>(b.denom_idx)] += b.count;
        res.backtrack_steps.push_back(BacktrackStep{
            curr,
            next_curr,
            curr * g,
            next_curr * g,
            b_idx,
            b.denom_idx,
            b.denom_val,
            b.count
        });
        curr = next_curr;
    }

    res.total_notes_dispensed = best[static_cast<size_t>(W_scaled)];

    // Compare Greedy optimality with DP optimality
    if (res.greedy.success) {
        if (res.greedy.total_notes == res.total_notes_dispensed) {
            res.greedy.status = "OPTIMAL";
            res.greedy.message = "Greedy matched DP minimum (" +
                                 std::to_string(res.greedy.total_notes) + " notes)";
        } else {
            res.greedy.status = "SUBOPTIMAL";
            res.greedy.message = "Greedy used " + std::to_string(res.greedy.total_notes) +
                                 " notes vs DP optimal " +
                                 std::to_string(res.total_notes_dispensed) + " notes";
        }
    }

    if (commit_stock) {
        for (size_t i = 0; i < k; ++i) {
            C[i] -= res.dispensed[i];
        }
    }
    res.stock_after = C;
    long long after_cash = 0;
    for (size_t i = 0; i < k; ++i) {
        after_cash += D[i] * res.stock_after[i];
    }
    res.total_cash_after = after_cash;
    res.success = true;
    res.flow_stage = "OPTIMAL_DISPENSE";
    res.message = "Optimal solution found: " + std::to_string(res.total_notes_dispensed) +
                  " notes dispensed.";

    return res;
}

} // namespace atm

#endif // ATM_ALGORITHM_HPP
