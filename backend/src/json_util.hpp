#ifndef JSON_UTIL_HPP
#define JSON_UTIL_HPP

#include <cctype>
#include <sstream>
#include <string>
#include <vector>

namespace json {

inline std::string escape(const std::string& s) {
    std::ostringstream oss;
    for (char c : s) {
        switch (c) {
            case '"': oss << "\\\""; break;
            case '\\': oss << "\\\\"; break;
            case '\b': oss << "\\b"; break;
            case '\f': oss << "\\f"; break;
            case '\n': oss << "\\n"; break;
            case '\r': oss << "\\r"; break;
            case '\t': oss << "\\t"; break;
            default:
                if (static_cast<unsigned char>(c) < 0x20) {
                    oss << "\\u00";
                    const char* hex = "0123456789abcdef";
                    oss << hex[(c >> 4) & 0xf] << hex[c & 0xf];
                } else {
                    oss << c;
                }
        }
    }
    return oss.str();
}

inline std::string str(const std::string& s) {
    return "\"" + escape(s) + "\"";
}

inline std::string int_array(const std::vector<long long>& arr) {
    std::ostringstream oss;
    oss << "[";
    for (size_t i = 0; i < arr.size(); ++i) {
        if (i > 0) oss << ",";
        oss << arr[i];
    }
    oss << "]";
    return oss.str();
}

inline bool find_key_pos(const std::string& body, const std::string& key, size_t& val_pos) {
    std::string needle = "\"" + key + "\"";
    size_t pos = body.find(needle);
    while (pos != std::string::npos) {
        size_t colon = pos + needle.size();
        while (colon < body.size() && std::isspace(static_cast<unsigned char>(body[colon]))) ++colon;
        if (colon < body.size() && body[colon] == ':') {
            val_pos = colon + 1;
            while (val_pos < body.size() && std::isspace(static_cast<unsigned char>(body[val_pos]))) ++val_pos;
            return val_pos < body.size();
        }
        pos = body.find(needle, pos + 1);
    }
    return false;
}

inline bool get_long(const std::string& body, const std::string& key, long long& out) {
    size_t pos = 0;
    if (!find_key_pos(body, key, pos)) return false;
    size_t end = pos;
    if (end < body.size() && (body[end] == '-' || body[end] == '+')) ++end;
    bool has_digit = false;
    while (end < body.size() && std::isdigit(static_cast<unsigned char>(body[end]))) {
        has_digit = true;
        ++end;
    }
    if (!has_digit) return false;
    try {
        out = std::stoll(body.substr(pos, end - pos));
        return true;
    } catch (...) {
        return false;
    }
}

inline bool get_bool(const std::string& body, const std::string& key, bool& out) {
    size_t pos = 0;
    if (!find_key_pos(body, key, pos)) return false;
    if (body.compare(pos, 4, "true") == 0) {
        out = true;
        return true;
    }
    if (body.compare(pos, 5, "false") == 0) {
        out = false;
        return true;
    }
    return false;
}

inline bool get_string(const std::string& body, const std::string& key, std::string& out) {
    size_t pos = 0;
    if (!find_key_pos(body, key, pos)) return false;
    if (body[pos] != '"') return false;
    ++pos;
    std::string res;
    while (pos < body.size()) {
        char c = body[pos++];
        if (c == '"') {
            out = res;
            return true;
        }
        if (c == '\\' && pos < body.size()) {
            char esc = body[pos++];
            switch (esc) {
                case '"': res.push_back('"'); break;
                case '\\': res.push_back('\\'); break;
                case '/': res.push_back('/'); break;
                case 'n': res.push_back('\n'); break;
                case 'r': res.push_back('\r'); break;
                case 't': res.push_back('\t'); break;
                default: res.push_back(esc); break;
            }
        } else {
            res.push_back(c);
        }
    }
    return false;
}

inline bool get_long_array(const std::string& body, const std::string& key, std::vector<long long>& out) {
    size_t pos = 0;
    if (!find_key_pos(body, key, pos)) return false;
    if (body[pos] != '[') return false;
    size_t end = body.find(']', pos);
    if (end == std::string::npos) return false;

    std::vector<long long> parsed;
    size_t i = pos + 1;
    while (i < end) {
        while (i < end && (std::isspace(static_cast<unsigned char>(body[i])) || body[i] == ',')) ++i;
        if (i >= end) break;
        size_t num_start = i;
        if (body[i] == '-' || body[i] == '+') ++i;
        bool has_digit = false;
        while (i < end && std::isdigit(static_cast<unsigned char>(body[i]))) {
            has_digit = true;
            ++i;
        }
        if (!has_digit) return false;
        try {
            parsed.push_back(std::stoll(body.substr(num_start, i - num_start)));
        } catch (...) {
            return false;
        }
    }
    out = parsed;
    return true;
}

} // namespace json

#endif // JSON_UTIL_HPP
