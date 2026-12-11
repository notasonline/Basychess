#pragma once
#include <cctype>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <map>
#include <sstream>
#include <stdexcept>
#include <string>
#include <string_view>
#include <variant>
#include <vector>

namespace bc {

struct JsonValue;
using JsonArray = std::vector<JsonValue>;
using JsonObject = std::map<std::string, JsonValue>;

struct JsonValue {
    using Storage = std::variant<std::nullptr_t, bool, int64_t, double, std::string, JsonArray, JsonObject>;
    Storage data = nullptr;

    JsonValue() = default;
    JsonValue(std::nullptr_t) : data(nullptr) {}
    JsonValue(bool b) : data(b) {}
    JsonValue(int32_t v) : data(static_cast<int64_t>(v)) {}
    JsonValue(uint32_t v) : data(static_cast<int64_t>(v)) {}
    JsonValue(int64_t v) : data(v) {}
    JsonValue(uint64_t v) : data(static_cast<int64_t>(v)) {}
    JsonValue(double v) : data(v) {}
    JsonValue(const char* s) : data(std::string(s ? s : "")) {}
    JsonValue(std::string s) : data(std::move(s)) {}
    JsonValue(JsonArray a) : data(std::move(a)) {}
    JsonValue(JsonObject o) : data(std::move(o)) {}

    bool isNull() const { return std::holds_alternative<std::nullptr_t>(data); }
    bool isBool() const { return std::holds_alternative<bool>(data); }
    bool isInt() const { return std::holds_alternative<int64_t>(data); }
    bool isDouble() const { return std::holds_alternative<double>(data); }
    bool isNumber() const { return isInt() || isDouble(); }
    bool isString() const { return std::holds_alternative<std::string>(data); }
    bool isArray() const { return std::holds_alternative<JsonArray>(data); }
    bool isObject() const { return std::holds_alternative<JsonObject>(data); }

    bool asBool(bool def = false) const {
        if (auto* p = std::get_if<bool>(&data)) return *p;
        if (auto* p = std::get_if<int64_t>(&data)) return *p != 0;
        return def;
    }

    int64_t asInt(int64_t def = 0) const {
        if (auto* p = std::get_if<int64_t>(&data)) return *p;
        if (auto* p = std::get_if<double>(&data)) return static_cast<int64_t>(*p);
        if (auto* p = std::get_if<std::string>(&data)) {
            if (!p->empty()) return std::strtoll(p->c_str(), nullptr, 10);
        }
        return def;
    }

    double asDouble(double def = 0.0) const {
        if (auto* p = std::get_if<double>(&data)) return *p;
        if (auto* p = std::get_if<int64_t>(&data)) return static_cast<double>(*p);
        return def;
    }

    std::string asString(const std::string& def = "") const {
        if (auto* p = std::get_if<std::string>(&data)) return *p;
        return def;
    }

    const JsonArray& asArray() const {
        static const JsonArray empty;
        if (auto* p = std::get_if<JsonArray>(&data)) return *p;
        return empty;
    }

    const JsonObject& asObject() const {
        static const JsonObject empty;
        if (auto* p = std::get_if<JsonObject>(&data)) return *p;
        return empty;
    }

    bool has(const std::string& key) const {
        if (auto* o = std::get_if<JsonObject>(&data)) {
            return o->find(key) != o->end();
        }
        return false;
    }

    const JsonValue& get(const std::string& key) const {
        static const JsonValue nullVal;
        if (auto* o = std::get_if<JsonObject>(&data)) {
            auto it = o->find(key);
            if (it != o->end()) return it->second;
        }
        return nullVal;
    }

    std::string getString(const std::string& key, const std::string& def = "") const {
        const auto& v = get(key);
        return v.isString() ? v.asString() : def;
    }

    int64_t getInt(const std::string& key, int64_t def = 0) const {
        const auto& v = get(key);
        return v.isNumber() ? v.asInt(def) : def;
    }

    bool getBool(const std::string& key, bool def = false) const {
        const auto& v = get(key);
        return v.isBool() ? v.asBool(def) : def;
    }
};

class JsonParser {
    std::string_view s_;
    size_t pos_ = 0;

    void skipWs() {
        while (pos_ < s_.size() && (s_[pos_] == ' ' || s_[pos_] == '\t' || s_[pos_] == '\r' || s_[pos_] == '\n')) {
            ++pos_;
        }
    }

    char peek() const { return pos_ < s_.size() ? s_[pos_] : '\0'; }

    static void appendUtf8(std::string& out, uint32_t cp) {
        if (cp <= 0x7F) {
            out.push_back(static_cast<char>(cp));
        } else if (cp <= 0x7FF) {
            out.push_back(static_cast<char>(0xC0 | (cp >> 6)));
            out.push_back(static_cast<char>(0x80 | (cp & 0x3F)));
        } else if (cp <= 0xFFFF) {
            out.push_back(static_cast<char>(0xE0 | (cp >> 12)));
            out.push_back(static_cast<char>(0x80 | ((cp >> 6) & 0x3F)));
            out.push_back(static_cast<char>(0x80 | (cp & 0x3F)));
        } else {
            out.push_back(static_cast<char>(0xF0 | (cp >> 18)));
            out.push_back(static_cast<char>(0x80 | ((cp >> 12) & 0x3F)));
            out.push_back(static_cast<char>(0x80 | ((cp >> 6) & 0x3F)));
            out.push_back(static_cast<char>(0x80 | (cp & 0x3F)));
        }
    }

    uint32_t parseHex4() {
        uint32_t v = 0;
        for (int i = 0; i < 4 && pos_ < s_.size(); ++i) {
            char c = s_[pos_++];
            v <<= 4;
            if (c >= '0' && c <= '9') v |= (c - '0');
            else if (c >= 'a' && c <= 'f') v |= (c - 'a' + 10);
            else if (c >= 'A' && c <= 'F') v |= (c - 'A' + 10);
        }
        return v;
    }

    std::string parseString() {
        ++pos_; // skip '"'
        std::string out;
        while (pos_ < s_.size()) {
            char c = s_[pos_++];
            if (c == '"') return out;
            if (c == '\\' && pos_ < s_.size()) {
                char e = s_[pos_++];
                switch (e) {
                    case '"': out.push_back('"'); break;
                    case '\\': out.push_back('\\'); break;
                    case '/': out.push_back('/'); break;
                    case 'b': out.push_back('\b'); break;
                    case 'f': out.push_back('\f'); break;
                    case 'n': out.push_back('\n'); break;
                    case 'r': out.push_back('\r'); break;
                    case 't': out.push_back('\t'); break;
                    case 'u': {
                        uint32_t cp = parseHex4();
                        if (cp >= 0xD800 && cp <= 0xDBFF && pos_ + 2 <= s_.size() && s_[pos_] == '\\' && s_[pos_ + 1] == 'u') {
                            pos_ += 2;
                            uint32_t lo = parseHex4();
                            if (lo >= 0xDC00 && lo <= 0xDFFF) {
                                cp = 0x10000 + (((cp - 0xD800) << 10) | (lo - 0xDC00));
                            }
                        }
                        appendUtf8(out, cp);
                        break;
                    }
                    default: out.push_back(e); break;
                }
            } else {
                out.push_back(c);
            }
        }
        return out;
    }

    JsonValue parseNumber() {
        size_t start = pos_;
        bool isFloat = false;
        if (pos_ < s_.size() && (s_[pos_] == '-' || s_[pos_] == '+')) ++pos_;
        while (pos_ < s_.size() && std::isdigit(static_cast<unsigned char>(s_[pos_]))) ++pos_;
        if (pos_ < s_.size() && s_[pos_] == '.') {
            isFloat = true;
            ++pos_;
            while (pos_ < s_.size() && std::isdigit(static_cast<unsigned char>(s_[pos_]))) ++pos_;
        }
        if (pos_ < s_.size() && (s_[pos_] == 'e' || s_[pos_] == 'E')) {
            isFloat = true;
            ++pos_;
            if (pos_ < s_.size() && (s_[pos_] == '-' || s_[pos_] == '+')) ++pos_;
            while (pos_ < s_.size() && std::isdigit(static_cast<unsigned char>(s_[pos_]))) ++pos_;
        }
        std::string tmp(s_.substr(start, pos_ - start));
        if (isFloat) return JsonValue(std::strtod(tmp.c_str(), nullptr));
        return JsonValue(static_cast<int64_t>(std::strtoll(tmp.c_str(), nullptr, 10)));
    }

    JsonValue parseValue() {
        skipWs();
        char c = peek();
        if (c == '"') return JsonValue(parseString());
        if (c == '{') {
            ++pos_;
            JsonObject obj;
            skipWs();
            if (peek() == '}') { ++pos_; return JsonValue(std::move(obj)); }
            while (pos_ < s_.size()) {
                skipWs();
                if (peek() != '"') break;
                std::string k = parseString();
                skipWs();
                if (peek() == ':') ++pos_;
                obj.emplace(std::move(k), parseValue());
                skipWs();
                if (peek() == ',') { ++pos_; continue; }
                if (peek() == '}') { ++pos_; break; }
                break;
            }
            return JsonValue(std::move(obj));
        }
        if (c == '[') {
            ++pos_;
            JsonArray arr;
            skipWs();
            if (peek() == ']') { ++pos_; return JsonValue(std::move(arr)); }
            while (pos_ < s_.size()) {
                arr.push_back(parseValue());
                skipWs();
                if (peek() == ',') { ++pos_; continue; }
                if (peek() == ']') { ++pos_; break; }
                break;
            }
            return JsonValue(std::move(arr));
        }
        if (c == 't' && s_.substr(pos_, 4) == "true") { pos_ += 4; return JsonValue(true); }
        if (c == 'f' && s_.substr(pos_, 5) == "false") { pos_ += 5; return JsonValue(false); }
        if (c == 'n' && s_.substr(pos_, 4) == "null") { pos_ += 4; return JsonValue(nullptr); }
        if (c == '-' || std::isdigit(static_cast<unsigned char>(c))) return parseNumber();
        return JsonValue(nullptr);
    }

public:
    explicit JsonParser(std::string_view s) : s_(s) {}
    JsonValue parse() { return parseValue(); }
};

inline JsonValue parseJson(std::string_view s) {
    return JsonParser(s).parse();
}

inline void writeJsonString(std::string& out, std::string_view s) {
    out.push_back('"');
    for (unsigned char c : s) {
        switch (c) {
            case '"': out += "\\\""; break;
            case '\\': out += "\\\\"; break;
            case '\b': out += "\\b"; break;
            case '\f': out += "\\f"; break;
            case '\n': out += "\\n"; break;
            case '\r': out += "\\r"; break;
            case '\t': out += "\\t"; break;
            default:
                if (c < 0x20) {
                    char buf[8];
                    std::snprintf(buf, sizeof(buf), "\\u%04x", c);
                    out += buf;
                } else {
                    out.push_back(static_cast<char>(c));
                }
                break;
        }
    }
    out.push_back('"');
}

inline void stringifyJsonInto(std::string& out, const JsonValue& v) {
    if (v.isNull()) {
        out += "null";
    } else if (v.isBool()) {
        out += v.asBool() ? "true" : "false";
    } else if (v.isInt()) {
        out += std::to_string(v.asInt());
    } else if (v.isDouble()) {
        double d = v.asDouble();
        if (!std::isfinite(d)) {
            out += "null";
        } else {
            char buf[64];
            std::snprintf(buf, sizeof(buf), "%.6g", d);
            out += buf;
        }
    } else if (v.isString()) {
        writeJsonString(out, v.asString());
    } else if (v.isArray()) {
        out.push_back('[');
        const auto& arr = v.asArray();
        for (size_t i = 0; i < arr.size(); ++i) {
            if (i) out.push_back(',');
            stringifyJsonInto(out, arr[i]);
        }
        out.push_back(']');
    } else if (v.isObject()) {
        out.push_back('{');
        const auto& obj = v.asObject();
        bool first = true;
        for (const auto& [k, val] : obj) {
            if (!first) out.push_back(',');
            first = false;
            writeJsonString(out, k);
            out.push_back(':');
            stringifyJsonInto(out, val);
        }
        out.push_back('}');
    }
}

inline std::string stringifyJson(const JsonValue& v) {
    std::string out;
    out.reserve(256);
    stringifyJsonInto(out, v);
    return out;
}

} // namespace bc
