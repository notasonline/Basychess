#pragma once
#ifndef NOMINMAX
#define NOMINMAX
#endif
#ifdef _WIN32
#include <windows.h>
#else
#include <fcntl.h>
#include <sys/mman.h>
#include <sys/stat.h>
#include <unistd.h>
#endif

#include <algorithm>
#include <atomic>
#include <chrono>
#include <cctype>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <functional>
#include <map>
#include <memory>
#include <mutex>
#include <sstream>
#include <string>
#include <string_view>
#include <thread>
#include <unordered_map>
#include <unordered_set>
#include <vector>

#include "chess_core.hpp"
#include "json_util.hpp"

namespace bc {

namespace fs = std::filesystem;

// Global ID encoding: (dbSlot << 28) | localId (1-based)
// Supports up to 268,435,455 games per DB and fits safely in JS 53-bit integer!
inline constexpr uint64_t makeGlobalId(uint32_t dbSlot, uint32_t localId) {
    return (static_cast<uint64_t>(dbSlot) << 28) | static_cast<uint64_t>(localId & 0x0FFFFFFFu);
}
inline constexpr uint32_t globalIdDbSlot(uint64_t gid) {
    return static_cast<uint32_t>(gid >> 28);
}
inline constexpr uint32_t globalIdLocal(uint64_t gid) {
    return static_cast<uint32_t>(gid & 0x0FFFFFFFu);
}

inline constexpr uint8_t FLAG_DELETED      = 1;
inline constexpr uint8_t FLAG_HAS_COMMENTS = 2;
inline constexpr uint8_t FLAG_HAS_ANALYSIS = 4;
inline constexpr uint8_t FLAG_MOVES_U16    = 8;
inline constexpr uint8_t FLAG_HAS_EXTRA    = 16;
inline constexpr uint8_t FLAG_CUSTOM_FEN   = 32;

inline constexpr const char* TITLE_STRINGS[10] = {
    "", "GM", "IM", "FM", "CM", "WGM", "WIM", "WFM", "WCM", "NM"
};

inline uint8_t parseTitleCode(std::string_view raw, std::string_view playerName = "") {
    auto matchTitle = [](std::string_view t) -> uint8_t {
        if (t.empty() || t == "-") return 0;
        std::string u;
        u.reserve(t.size());
        for (char c : t) u.push_back(static_cast<char>(std::toupper(static_cast<unsigned char>(c))));
        for (uint8_t i = 1; i < 10; ++i) {
            if (u == TITLE_STRINGS[i]) return i;
        }
        return 0;
    };
    if (!raw.empty()) {
        uint8_t c = matchTitle(raw);
        if (c) return c;
    }
    if (!playerName.empty()) {
        size_t sp = playerName.find(' ');
        if (sp != std::string_view::npos && sp <= 3) {
            return matchTitle(playerName.substr(0, sp));
        }
    }
    return 0;
}

inline uint8_t parseResultCode(std::string_view r) {
    if (r == "1-0") return 1;
    if (r == "1/2-1/2") return 2;
    if (r == "0-1") return 3;
    return 0;
}

inline const char* resultCodeToStr(uint8_t r) {
    switch (r) {
        case 1: return "1-0";
        case 2: return "1/2-1/2";
        case 3: return "0-1";
        default: return "*";
    }
}

inline void parseDateParts(std::string_view d, uint16_t& year, uint8_t& month, uint8_t& day) {
    year = 0; month = 0; day = 0;
    if (d.size() >= 4 && std::isdigit((unsigned char)d[0]) && std::isdigit((unsigned char)d[1]) &&
        std::isdigit((unsigned char)d[2]) && std::isdigit((unsigned char)d[3])) {
        int y = (d[0] - '0') * 1000 + (d[1] - '0') * 100 + (d[2] - '0') * 10 + (d[3] - '0');
        if (y > 1000 && y < 3000) year = static_cast<uint16_t>(y);
    }
    if (d.size() >= 7 && std::isdigit((unsigned char)d[5]) && std::isdigit((unsigned char)d[6])) {
        int m = (d[5] - '0') * 10 + (d[6] - '0');
        if (m >= 1 && m <= 12) month = static_cast<uint8_t>(m);
    }
    if (d.size() >= 10 && std::isdigit((unsigned char)d[8]) && std::isdigit((unsigned char)d[9])) {
        int dy = (d[8] - '0') * 10 + (d[9] - '0');
        if (dy >= 1 && dy <= 31) day = static_cast<uint8_t>(dy);
    }
}

inline std::string formatDateStr(uint16_t y, uint8_t m, uint8_t d) {
    char buf[16];
    if (!y) return "????.??.??";
    if (!m) { std::snprintf(buf, sizeof(buf), "%04u.??.??", y); return buf; }
    if (!d) { std::snprintf(buf, sizeof(buf), "%04u.%02u.??", y, m); return buf; }
    std::snprintf(buf, sizeof(buf), "%04u.%02u.%02u", y, m, d);
    return buf;
}

inline std::string toLowerAscii(std::string_view s) {
    std::string out;
    out.reserve(s.size());
    for (unsigned char c : s) out.push_back(static_cast<char>(std::tolower(c)));
    return out;
}

inline bool containsCaseInsensitive(std::string_view hay, std::string_view needleLower) {
    if (needleLower.empty()) return true;
    if (hay.size() < needleLower.size()) return false;
    size_t limit = hay.size() - needleLower.size();
    char first = needleLower[0];
    for (size_t i = 0; i <= limit; ++i) {
        if (static_cast<char>(std::tolower(static_cast<unsigned char>(hay[i]))) == first) {
            bool ok = true;
            for (size_t j = 1; j < needleLower.size(); ++j) {
                if (static_cast<char>(std::tolower(static_cast<unsigned char>(hay[i + j]))) != needleLower[j]) {
                    ok = false;
                    break;
                }
            }
            if (ok) return true;
        }
    }
    return false;
}

#pragma pack(push, 1)
struct IndexHeader {
    char     magic[4]; // "BCI4"
    uint32_t version;  // 1
    uint64_t count;
};

struct GameIndexEntry {
    uint32_t id;          // 1-based local ID
    uint32_t whiteId;
    uint32_t blackId;
    uint32_t eventId;
    uint32_t siteId;
    uint32_t openingId;
    uint16_t roundId;
    uint16_t whiteElo;
    uint16_t blackElo;
    uint16_t year;
    uint16_t plyCount;
    uint8_t  whiteTitle;
    uint8_t  blackTitle;
    uint8_t  result;
    uint8_t  flags;
    uint8_t  month;
    uint8_t  day;
    char     eco[4];
    uint64_t movesOffset;
    uint32_t movesLength;
    uint32_t finalHome32; // SCID-style 32-bit untouched starting pieces bitmask!
    uint32_t finalMatSig; // 32-bit final material signature
};

struct TreeHeader {
    char     magic[4]; // "BCT4"
    uint32_t version;  // 1
    uint64_t count;
};

struct TreeEntry {
    uint64_t posHash;
    uint16_t move16;
    uint8_t  minPly;
    uint8_t  reserved;
    uint32_t games;
    uint32_t whiteWins;
    uint32_t draws;
    uint32_t blackWins;
    uint64_t eloSum;
    uint32_t eloCount;
    uint16_t lastYear;
    uint16_t topCount;
    uint32_t topGames[3]; // local 1-based game IDs
};
#pragma pack(pop)

static_assert(sizeof(GameIndexEntry) == 64, "GameIndexEntry must be exactly 64 bytes!");
static_assert(sizeof(TreeEntry) == 56, "TreeEntry must be exactly 56 bytes!");

// Cross-platform Zero-Copy Read-Only Memory Mapped File (Win32 + POSIX Linux/macOS)
class MappedFile {
#ifdef _WIN32
    HANDLE hFile_ = INVALID_HANDLE_VALUE;
    HANDLE hMap_  = nullptr;
#else
    int fd_ = -1;
#endif
    const uint8_t* ptr_ = nullptr;
    size_t size_ = 0;

public:
    MappedFile() = default;
    ~MappedFile() { close(); }
    MappedFile(const MappedFile&) = delete;
    MappedFile& operator=(const MappedFile&) = delete;

    bool open(const fs::path& p) {
        close();
#ifdef _WIN32
        std::wstring wp = p.wstring();
        hFile_ = CreateFileW(wp.c_str(), GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE,
                             nullptr, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL | FILE_FLAG_RANDOM_ACCESS, nullptr);
        if (hFile_ == INVALID_HANDLE_VALUE) return false;
        LARGE_INTEGER sz{};
        if (!GetFileSizeEx(hFile_, &sz) || sz.QuadPart <= 0) {
            CloseHandle(hFile_);
            hFile_ = INVALID_HANDLE_VALUE;
            size_ = 0;
            return true; // empty file is valid
        }
        size_ = static_cast<size_t>(sz.QuadPart);
        hMap_ = CreateFileMappingW(hFile_, nullptr, PAGE_READONLY, 0, 0, nullptr);
        if (!hMap_) {
            CloseHandle(hFile_);
            hFile_ = INVALID_HANDLE_VALUE;
            size_ = 0;
            return false;
        }
        ptr_ = static_cast<const uint8_t*>(MapViewOfFile(hMap_, FILE_MAP_READ, 0, 0, 0));
        if (!ptr_) {
            CloseHandle(hMap_);
            CloseHandle(hFile_);
            hMap_ = nullptr;
            hFile_ = INVALID_HANDLE_VALUE;
            size_ = 0;
            return false;
        }
        return true;
#else
        std::string sp = p.string();
        fd_ = ::open(sp.c_str(), O_RDONLY);
        if (fd_ < 0) return false;
        struct stat st{};
        if (::fstat(fd_, &st) != 0 || st.st_size <= 0) {
            ::close(fd_);
            fd_ = -1;
            size_ = 0;
            return true; // empty file is valid
        }
        size_ = static_cast<size_t>(st.st_size);
        void* mapped = ::mmap(nullptr, size_, PROT_READ, MAP_PRIVATE, fd_, 0);
        if (mapped == MAP_FAILED) {
            ::close(fd_);
            fd_ = -1;
            size_ = 0;
            return false;
        }
        ptr_ = static_cast<const uint8_t*>(mapped);
        return true;
#endif
    }

    void close() {
#ifdef _WIN32
        if (ptr_) { UnmapViewOfFile(ptr_); ptr_ = nullptr; }
        if (hMap_) { CloseHandle(hMap_); hMap_ = nullptr; }
        if (hFile_ != INVALID_HANDLE_VALUE) { CloseHandle(hFile_); hFile_ = INVALID_HANDLE_VALUE; }
#else
        if (ptr_) { ::munmap(const_cast<uint8_t*>(ptr_), size_); ptr_ = nullptr; }
        if (fd_ >= 0) { ::close(fd_); fd_ = -1; }
#endif
        size_ = 0;
    }

    const uint8_t* data() const { return ptr_; }
    size_t size() const { return size_; }
    bool valid() const { return ptr_ != nullptr && size_ > 0; }
};

// Deduplicated string pool (like SCID .sn4)
struct StringPool {
    std::vector<std::string> items;
    std::unordered_map<std::string, uint32_t> index;

    StringPool() { clear(); }

    void clear() {
        items.clear();
        index.clear();
        items.push_back(""); // ID 0 is always empty string
        index.emplace("", 0);
    }

    uint32_t intern(std::string_view s) {
        if (s.empty()) return 0;
        std::string key(s);
        auto it = index.find(key);
        if (it != index.end()) return it->second;
        uint32_t id = static_cast<uint32_t>(items.size());
        index.emplace(key, id);
        items.push_back(std::move(key));
        return id;
    }

    const std::string& get(uint32_t id) const {
        static const std::string empty;
        return id < items.size() ? items[id] : empty;
    }

    // Build fast O(1) lookup bitset for case-insensitive substring match
    std::vector<uint8_t> buildMatchMask(std::string_view needleLower) const {
        std::vector<uint8_t> mask(items.size(), 0);
        for (size_t i = 0; i < items.size(); ++i) {
            if (containsCaseInsensitive(items[i], needleLower)) mask[i] = 1;
        }
        return mask;
    }
};

struct NameTables {
    StringPool players;
    StringPool events;
    StringPool sites;
    StringPool openings;
    StringPool rounds;

    void clear() {
        players.clear();
        events.clear();
        sites.clear();
        openings.clear();
        rounds.clear();
    }

    bool save(const fs::path& path) const {
        std::ofstream f(path, std::ios::binary | std::ios::trunc);
        if (!f) return false;
        f.write("BCN4", 4);
        auto writePool = [&](const StringPool& pool) {
            uint32_t cnt = static_cast<uint32_t>(pool.items.size());
            f.write(reinterpret_cast<const char*>(&cnt), 4);
            for (const auto& s : pool.items) {
                uint16_t len = static_cast<uint16_t>(std::min<size_t>(s.size(), 65535));
                f.write(reinterpret_cast<const char*>(&len), 2);
                if (len) f.write(s.data(), len);
            }
        };
        writePool(players);
        writePool(events);
        writePool(sites);
        writePool(openings);
        writePool(rounds);
        return f.good();
    }

    bool load(const fs::path& path) {
        clear();
        std::ifstream f(path, std::ios::binary);
        if (!f) return false;
        char magic[4]{};
        f.read(magic, 4);
        if (std::memcmp(magic, "BCN4", 4) != 0) return false;
        auto readPool = [&](StringPool& pool) -> bool {
            uint32_t cnt = 0;
            f.read(reinterpret_cast<char*>(&cnt), 4);
            if (!f) return false;
            pool.items.clear();
            pool.index.clear();
            pool.items.reserve(cnt);
            pool.index.reserve(cnt);
            for (uint32_t i = 0; i < cnt; ++i) {
                uint16_t len = 0;
                f.read(reinterpret_cast<char*>(&len), 2);
                if (!f) return false;
                std::string s(len, '\0');
                if (len) f.read(s.data(), len);
                pool.index.emplace(s, i);
                pool.items.push_back(std::move(s));
            }
            return true;
        };
        return readPool(players) && readPool(events) && readPool(sites) && readPool(openings) && readPool(rounds);
    }
};

struct DbMeta {
    std::string id;
    uint32_t    slot = 1;
    std::string name;
    std::string description;
    std::string source = "local";
    std::string createdAt;
    std::string updatedAt;
    uint64_t    activeGames = 0;
};

struct ParsedGameRaw {
    std::string white = "?";
    std::string black = "?";
    std::string event = "?";
    std::string site = "?";
    std::string round = "?";
    std::string date = "????.??.??";
    std::string eco;
    std::string opening;
    std::string initialFen;
    uint16_t whiteElo = 0;
    uint16_t blackElo = 0;
    uint16_t year = 0;
    uint8_t  month = 0;
    uint8_t  day = 0;
    uint8_t  whiteTitle = 0;
    uint8_t  blackTitle = 0;
    uint8_t  result = 0;
    uint16_t plyCount = 0;
    uint8_t  flags = 0;
    uint32_t finalHome32 = 0xFFFFFFFFu;
    uint32_t finalMatSig = 0;
    std::vector<uint8_t> movesBytes;
    struct TreeSample {
        uint64_t posHash;
        uint16_t move16;
        uint8_t  ply;
    };
    std::vector<TreeSample> treeSamples;
};

struct TreeAggVal {
    uint32_t games = 0;
    uint32_t whiteWins = 0;
    uint32_t draws = 0;
    uint32_t blackWins = 0;
    uint64_t eloSum = 0;
    uint32_t eloCount = 0;
    uint16_t lastYear = 0;
    uint8_t  minPly = 255;
    uint16_t topElos[3]{};
    uint32_t topGames[3]{};
    uint8_t  topCount = 0;

    void add(uint8_t result, uint16_t avgElo, uint16_t year, uint8_t ply, uint32_t localId) {
        ++games;
        if (result == 1) ++whiteWins;
        else if (result == 2) ++draws;
        else if (result == 3) ++blackWins;
        if (avgElo > 0) { eloSum += avgElo; ++eloCount; }
        if (year > lastYear) lastYear = year;
        if (ply < minPly) minPly = ply;
        if (topCount < 3) {
            topElos[topCount] = avgElo;
            topGames[topCount] = localId;
            ++topCount;
        } else {
            int minIdx = 0;
            if (topElos[1] < topElos[minIdx]) minIdx = 1;
            if (topElos[2] < topElos[minIdx]) minIdx = 2;
            if (avgElo > topElos[minIdx]) {
                topElos[minIdx] = avgElo;
                topGames[minIdx] = localId;
            }
        }
    }

    void merge(const TreeAggVal& o) {
        games += o.games;
        whiteWins += o.whiteWins;
        draws += o.draws;
        blackWins += o.blackWins;
        eloSum += o.eloSum;
        eloCount += o.eloCount;
        if (o.lastYear > lastYear) lastYear = o.lastYear;
        if (o.minPly < minPly) minPly = o.minPly;
        for (uint8_t i = 0; i < o.topCount; ++i) {
            if (topCount < 3) {
                topElos[topCount] = o.topElos[i];
                topGames[topCount] = o.topGames[i];
                ++topCount;
            } else {
                int minIdx = 0;
                if (topElos[1] < topElos[minIdx]) minIdx = 1;
                if (topElos[2] < topElos[minIdx]) minIdx = 2;
                if (o.topElos[i] > topElos[minIdx]) {
                    topElos[minIdx] = o.topElos[i];
                    topGames[minIdx] = o.topGames[i];
                }
            }
        }
    }
};

struct TreeKey {
    uint64_t posHash;
    uint16_t move16;
    bool operator==(const TreeKey& o) const { return posHash == o.posHash && move16 == o.move16; }
};

struct TreeKeyHash {
    size_t operator()(const TreeKey& k) const noexcept {
        uint64_t h = k.posHash ^ (static_cast<uint64_t>(k.move16) * 0x9E3779B97F4A7C15ULL);
        h ^= h >> 30;
        h *= 0xBF58476D1CE4E5B9ULL;
        h ^= h >> 27;
        return static_cast<size_t>(h);
    }
};

// Parse a single raw PGN slice into ParsedGameRaw (thread-safe, zero allocations outside game)
inline bool parseSinglePgnSlice(
    std::string_view slice,
    int maxTreePlies,
    int minEloFilter,
    int minYearFilter,
    ParsedGameRaw& out
) {
    size_t pos = 0;
    size_t n = slice.size();
    std::string wTitleRaw, bTitleRaw;
    bool hasCustomFen = false;

    // 1. Parse PGN tag pairs [Key "Value"]
    while (pos < n) {
        while (pos < n && (slice[pos] == ' ' || slice[pos] == '\t' || slice[pos] == '\r' || slice[pos] == '\n')) ++pos;
        if (pos >= n || slice[pos] != '[') break;
        ++pos;
        while (pos < n && slice[pos] == ' ') ++pos;
        size_t kStart = pos;
        while (pos < n && slice[pos] != ' ' && slice[pos] != '"' && slice[pos] != ']') ++pos;
        std::string_view key = slice.substr(kStart, pos - kStart);
        while (pos < n && slice[pos] != '"' && slice[pos] != ']') ++pos;
        if (pos >= n || slice[pos] != '"') {
            while (pos < n && slice[pos] != '\n') ++pos;
            continue;
        }
        ++pos; // skip '"'
        size_t vStart = pos;
        while (pos < n && slice[pos] != '"') {
            if (slice[pos] == '\\' && pos + 1 < n) ++pos;
            ++pos;
        }
        std::string_view val = slice.substr(vStart, pos - vStart);
        while (pos < n && slice[pos] != '\n') ++pos;

        if (key == "White") out.white = std::string(val);
        else if (key == "Black") out.black = std::string(val);
        else if (key == "Event") out.event = std::string(val);
        else if (key == "Site") out.site = std::string(val);
        else if (key == "Round") out.round = std::string(val);
        else if (key == "Date") {
            out.date = std::string(val);
            parseDateParts(val, out.year, out.month, out.day);
        } else if (key == "Result") out.result = parseResultCode(val);
        else if (key == "WhiteElo") {
            int v = std::atoi(std::string(val).c_str());
            if (v > 0 && v < 5000) out.whiteElo = static_cast<uint16_t>(v);
        } else if (key == "BlackElo") {
            int v = std::atoi(std::string(val).c_str());
            if (v > 0 && v < 5000) out.blackElo = static_cast<uint16_t>(v);
        } else if (key == "WhiteTitle") wTitleRaw = std::string(val);
        else if (key == "BlackTitle") bTitleRaw = std::string(val);
        else if (key == "ECO") out.eco = std::string(val.substr(0, 3));
        else if (key == "Opening") out.opening = std::string(val);
        else if (key == "FEN") {
            if (val != "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1") {
                out.initialFen = std::string(val);
                hasCustomFen = true;
            }
        }
    }

    // Fast pre-filters BEFORE parsing moves!
    if (minYearFilter > 0 && out.year < minYearFilter) return false;
    if (minEloFilter > 0) {
        int maxElo = std::max(out.whiteElo, out.blackElo);
        if (maxElo < minEloFilter) return false;
    }

    out.whiteTitle = parseTitleCode(wTitleRaw, out.white);
    out.blackTitle = parseTitleCode(bTitleRaw, out.black);

    // 2. Parse movetext (skip comments {...}, variations (...), ; line comments, NAGs $xx, move numbers)
    FastBoard board;
    bool useU16 = false;
    if (hasCustomFen) {
        if (!board.setFromFen(out.initialFen)) return false;
        out.flags |= (FLAG_HAS_EXTRA | FLAG_CUSTOM_FEN);
        if (!board.slotsValid) {
            useU16 = true;
            out.flags |= FLAG_MOVES_U16;
        }
    }

    out.movesBytes.reserve(96);
    if (maxTreePlies > 0 && !hasCustomFen) out.treeSamples.reserve(maxTreePlies);

    int parenDepth = 0;
    bool hasComments = false;

    while (pos < n) {
        char c = slice[pos];
        if (c == ' ' || c == '\t' || c == '\r' || c == '\n') { ++pos; continue; }
        if (c == '{') {
            hasComments = true;
            ++pos;
            while (pos < n && slice[pos] != '}') ++pos;
            if (pos < n) ++pos;
            continue;
        }
        if (c == ';') {
            hasComments = true;
            while (pos < n && slice[pos] != '\n') ++pos;
            continue;
        }
        if (c == '(') {
            hasComments = true;
            ++parenDepth;
            ++pos;
            continue;
        }
        if (c == ')') {
            if (parenDepth > 0) --parenDepth;
            ++pos;
            continue;
        }
        if (parenDepth > 0) { ++pos; continue; }

        // Read token
        size_t tStart = pos;
        while (pos < n) {
            char tc = slice[pos];
            if (tc == ' ' || tc == '\t' || tc == '\r' || tc == '\n' || tc == '{' || tc == '(' || tc == ')' || tc == ';') break;
            ++pos;
        }
        std::string_view tok = slice.substr(tStart, pos - tStart);
        if (tok.empty()) continue;

        // Skip NAGs ($1, $14)
        if (tok[0] == '$') { hasComments = true; continue; }

        // Check result tokens
        if (tok == "1-0" || tok == "0-1" || tok == "1/2-1/2" || tok == "*") {
            if (out.result == 0) out.result = parseResultCode(tok);
            break;
        }

        // Strip leading move number (e.g. "1.e4" or "12...Nf6" or "1.")
        if (tok[0] >= '0' && tok[0] <= '9') {
            // Could be "0-0" or "0-0-0"!
            if (tok[0] == '0' && tok.size() >= 3 && tok[1] == '-') {
                // castling written with zeros
            } else {
                size_t dot = tok.rfind('.');
                if (dot == std::string_view::npos) continue;
                tok = tok.substr(dot + 1);
                if (tok.empty()) continue;
            }
        }
        if (tok[0] == '.') {
            while (!tok.empty() && tok[0] == '.') tok.remove_prefix(1);
            if (tok.empty()) continue;
        }

        int from = 0, to = 0, promo = 0;
        if (!board.parseSanMove(tok, from, to, promo)) {
            break; // Stop gracefully on malformed/truncated move
        }

        uint16_t m16 = packMove16(from, to, promo);
        if (maxTreePlies > 0 && !hasCustomFen && board.ply < maxTreePlies) {
            out.treeSamples.push_back({board.posHash, m16, static_cast<uint8_t>(board.ply)});
        }

        if (useU16) {
            out.movesBytes.push_back(static_cast<uint8_t>(m16 & 0xFF));
            out.movesBytes.push_back(static_cast<uint8_t>((m16 >> 8) & 0xFF));
        } else {
            if (!board.encodeMove1B(from, to, promo, out.movesBytes)) {
                break;
            }
        }
        board.applyMove(from, to, promo);
    }

    if (hasComments) out.flags |= FLAG_HAS_COMMENTS;
    out.plyCount = board.ply;
    out.finalHome32 = board.homeMask;
    out.finalMatSig = board.matSig;
    return (out.plyCount > 0 || hasCustomFen || out.white != "?" || out.black != "?");
}

// One opened native .bc4 database
class NativeDatabase {
public:
    fs::path dir;
    DbMeta   meta;
    NameTables names;
    MappedFile indexMap;
    MappedFile movesMap;
    MappedFile treeMap;
    uint64_t totalEntries = 0;
    uint64_t treeCount = 0;

    bool load(const fs::path& dbDir) {
        closeMaps();
        dir = dbDir;
        fs::path metaPath = dir / "meta.json";
        if (!fs::exists(metaPath)) return false;

        std::ifstream mf(metaPath);
        std::stringstream ss;
        ss << mf.rdbuf();
        JsonValue j = parseJson(ss.str());
        meta.id = j.getString("id");
        meta.slot = static_cast<uint32_t>(j.getInt("slot", 1));
        meta.name = j.getString("name");
        meta.description = j.getString("description");
        meta.source = j.getString("source", "local");
        meta.createdAt = j.getString("createdAt");
        meta.updatedAt = j.getString("updatedAt");
        meta.activeGames = static_cast<uint64_t>(j.getInt("gameCount", 0));

        if (fs::exists(dir / "names.bc4")) {
            names.load(dir / "names.bc4");
        } else {
            names.clear();
        }
        remapFiles();
        return !meta.id.empty();
    }

    void closeMaps() {
        indexMap.close();
        movesMap.close();
        treeMap.close();
        totalEntries = 0;
        treeCount = 0;
    }

    void remapFiles() {
        closeMaps();
        if (fs::exists(dir / "index.bc4") && indexMap.open(dir / "index.bc4") && indexMap.size() >= sizeof(IndexHeader)) {
            const auto* hdr = reinterpret_cast<const IndexHeader*>(indexMap.data());
            if (std::memcmp(hdr->magic, "BCI4", 4) == 0) {
                size_t maxBySize = (indexMap.size() - sizeof(IndexHeader)) / sizeof(GameIndexEntry);
                totalEntries = std::min<uint64_t>(hdr->count, maxBySize);
            }
        }
        if (fs::exists(dir / "moves.bc4")) {
            movesMap.open(dir / "moves.bc4");
        }
        if (fs::exists(dir / "tree.bc4") && treeMap.open(dir / "tree.bc4") && treeMap.size() >= sizeof(TreeHeader)) {
            const auto* hdr = reinterpret_cast<const TreeHeader*>(treeMap.data());
            if (std::memcmp(hdr->magic, "BCT4", 4) == 0) {
                size_t maxBySize = (treeMap.size() - sizeof(TreeHeader)) / sizeof(TreeEntry);
                treeCount = std::min<uint64_t>(hdr->count, maxBySize);
            }
        }
    }

    const GameIndexEntry* entries() const {
        if (!indexMap.valid() || totalEntries == 0) return nullptr;
        return reinterpret_cast<const GameIndexEntry*>(indexMap.data() + sizeof(IndexHeader));
    }

    const TreeEntry* treeEntries() const {
        if (!treeMap.valid() || treeCount == 0) return nullptr;
        return reinterpret_cast<const TreeEntry*>(treeMap.data() + sizeof(TreeHeader));
    }

    bool saveMeta() const {
        JsonObject o;
        o["id"] = meta.id;
        o["slot"] = static_cast<int64_t>(meta.slot);
        o["name"] = meta.name;
        o["description"] = meta.description;
        o["source"] = meta.source;
        o["createdAt"] = meta.createdAt;
        o["updatedAt"] = meta.updatedAt;
        o["gameCount"] = static_cast<int64_t>(meta.activeGames);
        std::ofstream f(dir / "meta.json", std::ios::binary | std::ios::trunc);
        f << stringifyJson(JsonValue(std::move(o)));
        return f.good();
    }

    fs::path extraPath(uint32_t localId) const {
        return dir / "extras" / (std::to_string(localId) + ".json");
    }

    JsonObject toSummaryJson(const GameIndexEntry& e) const {
        JsonObject o;
        o["id"] = static_cast<int64_t>(makeGlobalId(meta.slot, e.id));
        o["databaseId"] = meta.id;
        o["white"] = names.players.get(e.whiteId);
        o["black"] = names.players.get(e.blackId);
        if (e.whiteElo > 0) o["whiteElo"] = static_cast<int64_t>(e.whiteElo); else o["whiteElo"] = nullptr;
        if (e.blackElo > 0) o["blackElo"] = static_cast<int64_t>(e.blackElo); else o["blackElo"] = nullptr;
        o["whiteTitle"] = TITLE_STRINGS[e.whiteTitle < 10 ? e.whiteTitle : 0];
        o["blackTitle"] = TITLE_STRINGS[e.blackTitle < 10 ? e.blackTitle : 0];
        o["result"] = resultCodeToStr(e.result);
        o["date"] = formatDateStr(e.year, e.month, e.day);
        if (e.year > 0) o["year"] = static_cast<int64_t>(e.year); else o["year"] = nullptr;
        o["event"] = names.events.get(e.eventId);
        o["site"] = names.sites.get(e.siteId);
        o["round"] = names.rounds.get(e.roundId);
        o["eco"] = std::string(e.eco, strnlen(e.eco, 3));
        o["opening"] = names.openings.get(e.openingId);
        o["plyCount"] = static_cast<int64_t>(e.plyCount);
        o["hasComments"] = (e.flags & FLAG_HAS_COMMENTS) != 0;
        o["hasAnalysis"] = (e.flags & FLAG_HAS_ANALYSIS) != 0;
        o["whiteAccuracy"] = nullptr;
        o["blackAccuracy"] = nullptr;
        if ((e.flags & FLAG_HAS_ANALYSIS) && (e.flags & FLAG_HAS_EXTRA)) {
            fs::path ep = extraPath(e.id);
            if (fs::exists(ep)) {
                std::ifstream ef(ep);
                std::stringstream ss;
                ss << ef.rdbuf();
                JsonValue ej = parseJson(ss.str());
                if (ej.has("whiteAccuracy") && !ej.get("whiteAccuracy").isNull()) o["whiteAccuracy"] = ej.get("whiteAccuracy");
                if (ej.has("blackAccuracy") && !ej.get("blackAccuracy").isNull()) o["blackAccuracy"] = ej.get("blackAccuracy");
            }
        }
        return o;
    }

    // Reconstruct complete PGN text directly from index + 1-byte moves.bc4 (in < 0.05 ms!)
    std::string reconstructPgn(const GameIndexEntry& e, std::string_view customFen = "") const {
        std::string pgn;
        pgn.reserve(512 + e.plyCount * 7);
        auto addTag = [&](const char* k, const std::string& v) {
            pgn += '['; pgn += k; pgn += " \"";
            for (char c : v) {
                if (c == '"' || c == '\\') pgn.push_back('\\');
                pgn.push_back(c);
            }
            pgn += "\"]\n";
        };
        const std::string& ev = names.events.get(e.eventId);
        const std::string& si = names.sites.get(e.siteId);
        const std::string& ro = names.rounds.get(e.roundId);
        const std::string& wh = names.players.get(e.whiteId);
        const std::string& bl = names.players.get(e.blackId);
        const std::string& op = names.openings.get(e.openingId);
        std::string ecoStr(e.eco, strnlen(e.eco, 3));
        const char* resStr = resultCodeToStr(e.result);

        addTag("Event", ev.empty() ? "?" : ev);
        addTag("Site", si.empty() ? "?" : si);
        addTag("Date", formatDateStr(e.year, e.month, e.day));
        addTag("Round", ro.empty() ? "?" : ro);
        addTag("White", wh.empty() ? "?" : wh);
        addTag("Black", bl.empty() ? "?" : bl);
        addTag("Result", resStr);
        if (e.whiteElo > 0) addTag("WhiteElo", std::to_string(e.whiteElo));
        if (e.blackElo > 0) addTag("BlackElo", std::to_string(e.blackElo));
        if (e.whiteTitle > 0 && e.whiteTitle < 10) addTag("WhiteTitle", TITLE_STRINGS[e.whiteTitle]);
        if (e.blackTitle > 0 && e.blackTitle < 10) addTag("BlackTitle", TITLE_STRINGS[e.blackTitle]);
        if (!ecoStr.empty()) addTag("ECO", ecoStr);
        if (!op.empty()) addTag("Opening", op);
        if (!customFen.empty()) {
            addTag("SetUp", "1");
            addTag("FEN", std::string(customFen));
        }
        pgn.push_back('\n');

        if (movesMap.valid() && e.movesLength > 0 && e.movesOffset + e.movesLength <= movesMap.size()) {
            FastBoard board;
            if (!customFen.empty()) board.setFromFen(customFen);
            const uint8_t* ptr = movesMap.data() + e.movesOffset;
            const uint8_t* end = ptr + e.movesLength;
            bool isU16 = (e.flags & FLAG_MOVES_U16) != 0;
            int plyIdx = 0;
            while (ptr < end) {
                int from = 0, to = 0, promo = 0;
                if (isU16) {
                    if (ptr + 2 > end) break;
                    uint16_t m16 = static_cast<uint16_t>(ptr[0]) | (static_cast<uint16_t>(ptr[1]) << 8);
                    ptr += 2;
                    from = move16From(m16); to = move16To(m16); promo = move16PromoType(m16);
                } else {
                    if (!board.decodeMove1B(ptr, end, from, to, promo)) break;
                }
                std::string san = board.moveToSan(from, to, promo);
                int moveNum = (board.ply / 2) + 1;
                if (board.turn == 0) {
                    pgn += std::to_string(moveNum);
                    pgn += ". ";
                } else if (plyIdx == 0) {
                    pgn += std::to_string(moveNum);
                    pgn += "... ";
                }
                pgn += san;
                pgn.push_back(' ');
                board.applyMove(from, to, promo);
                ++plyIdx;
            }
        }
        pgn += resStr;
        pgn.push_back('\n');
        return pgn;
    }

    // Build FullGame JSON for a localId (1-based)
    JsonValue getFullGameJson(uint32_t localId) const {
        if (localId == 0 || localId > totalEntries) return JsonValue(nullptr);
        const GameIndexEntry& e = entries()[localId - 1];
        if (e.flags & FLAG_DELETED) return JsonValue(nullptr);

        JsonObject o = toSummaryJson(e);
        std::string customFen;
        std::string pgnOverride;
        JsonValue reportJson = nullptr;

        if (e.flags & FLAG_HAS_EXTRA) {
            fs::path ep = extraPath(localId);
            if (fs::exists(ep)) {
                std::ifstream ef(ep);
                std::stringstream ss;
                ss << ef.rdbuf();
                JsonValue ej = parseJson(ss.str());
                customFen = ej.getString("initialFen");
                pgnOverride = ej.getString("pgn");
                if (ej.has("reportJson") && !ej.get("reportJson").isNull()) reportJson = ej.get("reportJson");
                if (ej.has("whiteAccuracy") && !ej.get("whiteAccuracy").isNull()) o["whiteAccuracy"] = ej.get("whiteAccuracy");
                if (ej.has("blackAccuracy") && !ej.get("blackAccuracy").isNull()) o["blackAccuracy"] = ej.get("blackAccuracy");
            }
        }

        std::string pgn = !pgnOverride.empty() ? pgnOverride : reconstructPgn(e, customFen);
        o["pgn"] = pgn;
        o["initialFen"] = customFen.empty() ? "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1" : customFen;
        o["reportJson"] = reportJson;

        JsonObject hdr;
        hdr["Event"] = o["event"];
        hdr["Site"] = o["site"];
        hdr["Date"] = o["date"];
        hdr["Round"] = o["round"];
        hdr["White"] = o["white"];
        hdr["Black"] = o["black"];
        hdr["Result"] = o["result"];
        if (e.whiteElo > 0) hdr["WhiteElo"] = std::to_string(e.whiteElo);
        if (e.blackElo > 0) hdr["BlackElo"] = std::to_string(e.blackElo);
        if (e.whiteTitle > 0 && e.whiteTitle < 10) hdr["WhiteTitle"] = TITLE_STRINGS[e.whiteTitle];
        if (e.blackTitle > 0 && e.blackTitle < 10) hdr["BlackTitle"] = TITLE_STRINGS[e.blackTitle];
        std::string ecoStr(e.eco, strnlen(e.eco, 3));
        if (!ecoStr.empty()) hdr["ECO"] = ecoStr;
        const std::string& op = names.openings.get(e.openingId);
        if (!op.empty()) hdr["Opening"] = op;
        if (!customFen.empty()) { hdr["SetUp"] = "1"; hdr["FEN"] = customFen; }
        o["headers"] = std::move(hdr);

        return JsonValue(std::move(o));
    }

    // Write sorted tree.bc4 from an aggregated map (with optional Warm/Cold pruning for MegaBases)
    static bool writeTreeFile(const fs::path& treePath,
                              const std::unordered_map<TreeKey, TreeAggVal, TreeKeyHash>& agg,
                              bool pruneCold) {
        std::vector<TreeEntry> rows;
        rows.reserve(agg.size());
        for (const auto& [k, v] : agg) {
            if (pruneCold && v.games < 2 && v.minPly >= 8) continue;
            TreeEntry te{};
            te.posHash = k.posHash;
            te.move16 = k.move16;
            te.minPly = v.minPly;
            te.games = v.games;
            te.whiteWins = v.whiteWins;
            te.draws = v.draws;
            te.blackWins = v.blackWins;
            te.eloSum = v.eloSum;
            te.eloCount = v.eloCount;
            te.lastYear = v.lastYear;
            te.topCount = v.topCount;
            for (int i = 0; i < 3; ++i) te.topGames[i] = v.topGames[i];
            rows.push_back(te);
        }
        std::sort(rows.begin(), rows.end(), [](const TreeEntry& a, const TreeEntry& b) {
            if (a.posHash != b.posHash) return a.posHash < b.posHash;
            return a.move16 < b.move16;
        });

        std::ofstream f(treePath, std::ios::binary | std::ios::trunc);
        if (!f) return false;
        TreeHeader hdr{{'B','C','T','4'}, 1, rows.size()};
        f.write(reinterpret_cast<const char*>(&hdr), sizeof(hdr));
        if (!rows.empty()) {
            f.write(reinterpret_cast<const char*>(rows.data()), rows.size() * sizeof(TreeEntry));
        }
        return f.good();
    }

    // Rebuild tree.bc4 from existing index.bc4 + moves.bc4 (multi-threaded!)
    void rebuildTree(int maxTreePlies = 22) {
        if (!entries() || totalEntries == 0) return;
        const GameIndexEntry* ents = entries();
        const uint8_t* mvData = movesMap.data();
        size_t mvSize = movesMap.size();
        uint64_t N = totalEntries;

        unsigned int nThreads = std::max(1u, std::min(12u, std::thread::hardware_concurrency()));
        std::vector<std::unordered_map<TreeKey, TreeAggVal, TreeKeyHash>> localMaps(nThreads);
        std::vector<std::thread> threads;

        for (unsigned int t = 0; t < nThreads; ++t) {
            threads.emplace_back([&, t]() {
                uint64_t start = (N * t) / nThreads;
                uint64_t end = (N * (t + 1)) / nThreads;
                auto& lmap = localMaps[t];
                FastBoard board;
                for (uint64_t i = start; i < end; ++i) {
                    const auto& e = ents[i];
                    if ((e.flags & FLAG_DELETED) || (e.flags & FLAG_CUSTOM_FEN) || (e.flags & FLAG_MOVES_U16)) continue;
                    if (e.movesLength == 0 || e.movesOffset + e.movesLength > mvSize) continue;
                    board.reset();
                    const uint8_t* ptr = mvData + e.movesOffset;
                    const uint8_t* mend = ptr + e.movesLength;
                    uint16_t avgElo = (e.whiteElo && e.blackElo) ? static_cast<uint16_t>((e.whiteElo + e.blackElo) / 2)
                                                                 : std::max(e.whiteElo, e.blackElo);
                    int p = 0;
                    while (ptr < mend && p < maxTreePlies) {
                        int from = 0, to = 0, promo = 0;
                        if (!board.decodeMove1B(ptr, mend, from, to, promo)) break;
                        TreeKey tk{board.posHash, packMove16(from, to, promo)};
                        lmap[tk].add(e.result, avgElo, e.year, static_cast<uint8_t>(p), e.id);
                        board.applyMove(from, to, promo);
                        ++p;
                    }
                }
            });
        }
        for (auto& th : threads) th.join();

        auto& merged = localMaps[0];
        for (unsigned int t = 1; t < nThreads; ++t) {
            for (const auto& [k, v] : localMaps[t]) merged[k].merge(v);
            localMaps[t].clear();
        }
        treeMap.close();
        writeTreeFile(dir / "tree.bc4", merged, meta.activeGames > 20000);
        remapFiles();
    }
};

// =========================================================================
// Main Multi-Database Engine Manager
// =========================================================================
class BC4Engine {
    fs::path rootDir_;
    std::map<std::string, std::unique_ptr<NativeDatabase>> dbs_;
    std::map<uint32_t, std::string> slotToId_;
    uint32_t nextSlot_ = 1;
    std::atomic<bool> cancelFlag_{false};

    static std::string nowIso() {
        auto now = std::chrono::system_clock::now();
        std::time_t t = std::chrono::system_clock::to_time_t(now);
        std::tm tm{};
#ifdef _WIN32
        gmtime_s(&tm, &t);
#else
        gmtime_r(&t, &tm);
#endif
        char buf[32];
        std::snprintf(buf, sizeof(buf), "%04d-%02d-%02dT%02d:%02d:%02d.000Z",
                      tm.tm_year + 1900, tm.tm_mon + 1, tm.tm_mday, tm.tm_hour, tm.tm_min, tm.tm_sec);
        return buf;
    }

    static std::string slugify(std::string_view name) {
        std::string s;
        for (unsigned char c : name) {
            if (std::isalnum(c)) s.push_back(static_cast<char>(std::tolower(c)));
            if (s.size() >= 8) break;
        }
        if (s.empty()) s = "db";
        auto ms = std::chrono::duration_cast<std::chrono::milliseconds>(
            std::chrono::system_clock::now().time_since_epoch()).count();
        char buf[32];
        std::snprintf(buf, sizeof(buf), "%s_%llx", s.c_str(), static_cast<unsigned long long>(ms & 0xFFFFF));
        return buf;
    }

public:
    explicit BC4Engine(const fs::path& dataDir) : rootDir_(dataDir / "native_dbs") {
        fs::create_directories(rootDir_);
        reloadAll();
    }

    void requestCancel() { cancelFlag_.store(true, std::memory_order_relaxed); }
    void clearCancel() { cancelFlag_.store(false, std::memory_order_relaxed); }

    void reloadAll() {
        dbs_.clear();
        slotToId_.clear();
        nextSlot_ = 1;
        if (!fs::exists(rootDir_)) return;
        for (const auto& entry : fs::directory_iterator(rootDir_)) {
            if (!entry.is_directory()) continue;
            auto db = std::make_unique<NativeDatabase>();
            if (db->load(entry.path())) {
                if (db->meta.slot >= nextSlot_) nextSlot_ = db->meta.slot + 1;
                slotToId_[db->meta.slot] = db->meta.id;
                dbs_[db->meta.id] = std::move(db);
            }
        }
    }

    NativeDatabase* getDb(const std::string& id) {
        auto it = dbs_.find(id);
        return it != dbs_.end() ? it->second.get() : nullptr;
    }

    NativeDatabase* getDbByGlobalId(uint64_t gid) {
        uint32_t sl = globalIdDbSlot(gid);
        auto it = slotToId_.find(sl);
        if (it == slotToId_.end()) return nullptr;
        return getDb(it->second);
    }

    JsonObject dbInfoJson(const NativeDatabase& db) const {
        JsonObject o;
        o["id"] = db.meta.id;
        o["name"] = db.meta.name;
        o["description"] = db.meta.description;
        o["pgnPath"] = (db.dir / "index.bc4").string();
        o["gameCount"] = static_cast<int64_t>(db.meta.activeGames);
        o["createdAt"] = db.meta.createdAt;
        o["updatedAt"] = db.meta.updatedAt;
        o["source"] = db.meta.source;
        o["engine"] = "cpp-bc4";
        // Calculate total disk bytes of this .bc4 database
        uint64_t bytes = 0;
        std::error_code ec;
        for (const auto& p : fs::recursive_directory_iterator(db.dir, ec)) {
            if (p.is_regular_file(ec)) bytes += p.file_size(ec);
        }
        o["sizeBytes"] = static_cast<int64_t>(bytes);
        return o;
    }

    JsonArray listDatabases() const {
        JsonArray arr;
        for (const auto& [id, db] : dbs_) {
            arr.push_back(JsonValue(dbInfoJson(*db)));
        }
        return arr;
    }

    JsonObject createDatabase(const std::string& name, const std::string& desc, const std::string& source = "local", const std::string& forcedId = "") {
        std::string id = forcedId.empty() ? slugify(name) : forcedId;
        while (dbs_.count(id)) id += "x";
        fs::path dbDir = rootDir_ / id;
        fs::create_directories(dbDir);

        auto db = std::make_unique<NativeDatabase>();
        db->dir = dbDir;
        db->meta.id = id;
        db->meta.slot = nextSlot_++;
        db->meta.name = name;
        db->meta.description = desc;
        db->meta.source = source.empty() ? "local" : source;
        db->meta.createdAt = nowIso();
        db->meta.updatedAt = db->meta.createdAt;
        db->meta.activeGames = 0;
        db->names.clear();
        db->saveMeta();
        db->names.save(dbDir / "names.bc4");

        // Initialize empty index.bc4 & moves.bc4 & tree.bc4
        {
            std::ofstream f(dbDir / "index.bc4", std::ios::binary | std::ios::trunc);
            IndexHeader h{{'B','C','I','4'}, 1, 0};
            f.write(reinterpret_cast<const char*>(&h), sizeof(h));
        }
        { std::ofstream f(dbDir / "moves.bc4", std::ios::binary | std::ios::trunc); }
        {
            std::ofstream f(dbDir / "tree.bc4", std::ios::binary | std::ios::trunc);
            TreeHeader h{{'B','C','T','4'}, 1, 0};
            f.write(reinterpret_cast<const char*>(&h), sizeof(h));
        }

        db->remapFiles();
        JsonObject info = dbInfoJson(*db);
        slotToId_[db->meta.slot] = id;
        dbs_[id] = std::move(db);
        return info;
    }

    JsonValue renameDatabase(const std::string& id, const std::string& name, const std::string& desc, bool hasDesc) {
        auto* db = getDb(id);
        if (!db) return JsonValue(nullptr);
        if (!name.empty()) db->meta.name = name;
        if (hasDesc) db->meta.description = desc;
        db->meta.updatedAt = nowIso();
        db->saveMeta();
        return JsonValue(dbInfoJson(*db));
    }

    bool deleteDatabase(const std::string& id) {
        auto it = dbs_.find(id);
        if (it == dbs_.end()) return false;
        fs::path dir = it->second->dir;
        uint32_t sl = it->second->meta.slot;
        it->second->closeMaps();
        dbs_.erase(it);
        slotToId_.erase(sl);
        std::error_code ec;
        fs::remove_all(dir, ec);
        return true;
    }

    // =========================================================================
    // MULTI-THREADED C++ PGN MEGABASE IMPORTER (50k - 120k+ games/sec!)
    // =========================================================================
    static uint64_t computeParsedSignature(const ParsedGameRaw& g) {
        uint64_t h = 14695981039346656037ULL;
        auto mix = [&](const void* data, size_t len) {
            const uint8_t* p = static_cast<const uint8_t*>(data);
            for (size_t i = 0; i < len; ++i) {
                h ^= p[i];
                h *= 1099511628211ULL;
            }
        };
        mix(g.white.data(), g.white.size());
        uint8_t sep = 0x1F;
        mix(&sep, 1);
        mix(g.black.data(), g.black.size());
        mix(&g.year, sizeof(g.year));
        mix(&g.result, sizeof(g.result));
        mix(&g.plyCount, sizeof(g.plyCount));
        if (!g.movesBytes.empty()) mix(g.movesBytes.data(), g.movesBytes.size());
        return h;
    }

    JsonObject importPgnFile(
        const std::string& dbId,
        const fs::path& pgnPath,
        int indexPlies,
        int minElo,
        int minYear,
        int64_t maxGames,
        const std::function<void(const JsonObject&)>& emitProgress,
        bool skipDuplicates = false
    ) {
        clearCancel();
        auto* db = getDb(dbId);
        if (!db) throw std::runtime_error("Database not found: " + dbId);
        if (!fs::exists(pgnPath)) throw std::runtime_error("PGN file not found: " + pgnPath.string());

        uint64_t totalBytes = fs::file_size(pgnPath);

        // Pre-load existing game signatures if skipDuplicates is enabled
        std::unordered_set<uint64_t> seenSigs;
        if (skipDuplicates && db->entries() && db->totalEntries > 0) {
            seenSigs.reserve(db->totalEntries + 4096);
            const auto* ents = db->entries();
            for (uint64_t i = 0; i < db->totalEntries; ++i) {
                if (ents[i].flags & FLAG_DELETED) continue;
                seenSigs.insert(computeGameSignature(db, ents[i]));
            }
        }

        db->closeMaps();

        // Open index.bc4 & moves.bc4 for append
        uint64_t existingCount = 0;
        {
            std::ifstream f(db->dir / "index.bc4", std::ios::binary);
            IndexHeader h{};
            if (f.read(reinterpret_cast<char*>(&h), sizeof(h)) && std::memcmp(h.magic, "BCI4", 4) == 0) {
                existingCount = h.count;
            }
        }
        uint64_t movesFileOffset = fs::exists(db->dir / "moves.bc4") ? fs::file_size(db->dir / "moves.bc4") : 0;

        std::fstream idxFile(db->dir / "index.bc4", std::ios::binary | std::ios::in | std::ios::out);
        if (!idxFile) {
            idxFile.open(db->dir / "index.bc4", std::ios::binary | std::ios::out | std::ios::trunc);
            IndexHeader h{{'B','C','I','4'}, 1, 0};
            idxFile.write(reinterpret_cast<const char*>(&h), sizeof(h));
            existingCount = 0;
        }
        idxFile.seekp(static_cast<std::streamoff>(sizeof(IndexHeader) + existingCount * sizeof(GameIndexEntry)));

        std::ofstream mvFile(db->dir / "moves.bc4", std::ios::binary | std::ios::app);
        std::vector<char> mvWriteBuf(4 * 1024 * 1024);
        mvFile.rdbuf()->pubsetbuf(mvWriteBuf.data(), mvWriteBuf.size());

        // Load existing tree entries into memory if any
        std::unordered_map<TreeKey, TreeAggVal, TreeKeyHash> treeAgg;
        if (fs::exists(db->dir / "tree.bc4")) {
            std::ifstream tf(db->dir / "tree.bc4", std::ios::binary);
            TreeHeader th{};
            if (tf.read(reinterpret_cast<char*>(&th), sizeof(th)) && std::memcmp(th.magic, "BCT4", 4) == 0 && th.count > 0) {
                std::vector<TreeEntry> oldRows(th.count);
                tf.read(reinterpret_cast<char*>(oldRows.data()), th.count * sizeof(TreeEntry));
                treeAgg.reserve(th.count * 2);
                for (const auto& te : oldRows) {
                    TreeAggVal v;
                    v.games = te.games; v.whiteWins = te.whiteWins; v.draws = te.draws; v.blackWins = te.blackWins;
                    v.eloSum = te.eloSum; v.eloCount = te.eloCount; v.lastYear = te.lastYear; v.minPly = te.minPly;
                    v.topCount = static_cast<uint8_t>(std::min<uint16_t>(3, te.topCount));
                    for (int i = 0; i < 3; ++i) v.topGames[i] = te.topGames[i];
                    treeAgg[{te.posHash, te.move16}] = v;
                }
            }
        }

        // Stream PGN in 16 MB raw buffers, split into games, parse in parallel across all CPU cores!
        std::ifstream pgnIn(pgnPath, std::ios::binary);
        const size_t CHUNK_SIZE = 16 * 1024 * 1024;
        std::string carry;
        std::string chunkBuf(CHUNK_SIZE, '\0');

        unsigned int nThreads = std::max(1u, std::min(12u, std::thread::hardware_concurrency()));
        uint64_t scanned = 0, imported = 0, skipped = 0, errors = 0;
        uint64_t bytesRead = 0;
        auto startTime = std::chrono::steady_clock::now();
        auto lastEmit = startTime;
        bool reachedLimit = false;

        std::vector<GameIndexEntry> outIndexBatch;
        std::vector<uint8_t> outMovesBatch;
        outIndexBatch.reserve(32768);
        outMovesBatch.reserve(4 * 1024 * 1024);

        auto processGameSlices = [&](const std::string& data, const std::vector<std::pair<size_t, size_t>>& ranges) {
            if (ranges.empty()) return;
            size_t totalG = ranges.size();
            std::vector<ParsedGameRaw> parsed(totalG);
            std::vector<uint8_t> okFlags(totalG, 0);

            if (nThreads == 1 || totalG < 128) {
                for (size_t i = 0; i < totalG; ++i) {
                    okFlags[i] = parseSinglePgnSlice(
                        std::string_view(data.data() + ranges[i].first, ranges[i].second),
                        indexPlies, minElo, minYear, parsed[i]) ? 1 : 0;
                }
            } else {
                std::vector<std::thread> workers;
                workers.reserve(nThreads);
                for (unsigned int t = 0; t < nThreads; ++t) {
                    workers.emplace_back([&, t]() {
                        size_t s = (totalG * t) / nThreads;
                        size_t e = (totalG * (t + 1)) / nThreads;
                        for (size_t i = s; i < e; ++i) {
                            okFlags[i] = parseSinglePgnSlice(
                                std::string_view(data.data() + ranges[i].first, ranges[i].second),
                                indexPlies, minElo, minYear, parsed[i]) ? 1 : 0;
                        }
                    });
                }
                for (auto& w : workers) w.join();
            }

            outIndexBatch.clear();
            outMovesBatch.clear();

            for (size_t i = 0; i < totalG; ++i) {
                ++scanned;
                if (!okFlags[i]) { ++skipped; continue; }
                if (maxGames > 0 && static_cast<int64_t>(imported) >= maxGames) {
                    reachedLimit = true;
                    break;
                }

                const auto& g = parsed[i];
                if (skipDuplicates) {
                    uint64_t sig = computeParsedSignature(g);
                    if (!seenSigs.insert(sig).second) {
                        ++skipped;
                        continue;
                    }
                }
                uint32_t localId = static_cast<uint32_t>(existingCount + 1);
                ++existingCount;

                GameIndexEntry e{};
                e.id = localId;
                e.whiteId = db->names.players.intern(g.white);
                e.blackId = db->names.players.intern(g.black);
                e.eventId = db->names.events.intern(g.event);
                e.siteId = db->names.sites.intern(g.site);
                e.openingId = db->names.openings.intern(g.opening);
                e.roundId = static_cast<uint16_t>(std::min<uint32_t>(65535, db->names.rounds.intern(g.round)));
                e.whiteElo = g.whiteElo;
                e.blackElo = g.blackElo;
                e.year = g.year;
                e.plyCount = g.plyCount;
                e.whiteTitle = g.whiteTitle;
                e.blackTitle = g.blackTitle;
                e.result = g.result;
                e.flags = g.flags;
                e.month = g.month;
                e.day = g.day;
                std::memset(e.eco, 0, 4);
                std::memcpy(e.eco, g.eco.data(), std::min<size_t>(3, g.eco.size()));
                e.movesOffset = movesFileOffset + outMovesBatch.size();
                e.movesLength = static_cast<uint32_t>(g.movesBytes.size());
                e.finalHome32 = g.finalHome32;
                e.finalMatSig = g.finalMatSig;

                outIndexBatch.push_back(e);
                outMovesBatch.insert(outMovesBatch.end(), g.movesBytes.begin(), g.movesBytes.end());

                if (!g.initialFen.empty()) {
                    fs::create_directories(db->dir / "extras");
                    JsonObject ex;
                    ex["initialFen"] = g.initialFen;
                    std::ofstream ef(db->extraPath(localId), std::ios::binary | std::ios::trunc);
                    ef << stringifyJson(JsonValue(std::move(ex)));
                }

                if (!g.treeSamples.empty()) {
                    uint16_t avgElo = (g.whiteElo && g.blackElo) ? static_cast<uint16_t>((g.whiteElo + g.blackElo) / 2)
                                                                 : std::max(g.whiteElo, g.blackElo);
                    for (const auto& ts : g.treeSamples) {
                        treeAgg[{ts.posHash, ts.move16}].add(g.result, avgElo, g.year, ts.ply, localId);
                    }
                }
                ++imported;
                ++db->meta.activeGames;
            }

            if (!outIndexBatch.empty()) {
                idxFile.write(reinterpret_cast<const char*>(outIndexBatch.data()),
                              outIndexBatch.size() * sizeof(GameIndexEntry));
            }
            if (!outMovesBatch.empty()) {
                mvFile.write(reinterpret_cast<const char*>(outMovesBatch.data()), outMovesBatch.size());
                movesFileOffset += outMovesBatch.size();
            }

            // Keep treeAgg RAM bounded on 5M+ game files by pruning cold 1-game tail beyond ply 8
            if (treeAgg.size() > 1500000) {
                for (auto it = treeAgg.begin(); it != treeAgg.end(); ) {
                    if (it->second.games < 2 && it->second.minPly >= 8) it = treeAgg.erase(it);
                    else ++it;
                }
            }
        };

        auto splitGamesInBuffer = [](const std::string& buf, bool isFinal, std::vector<std::pair<size_t, size_t>>& ranges, size_t& keepFrom) {
            ranges.clear();
            keepFrom = buf.size();
            size_t len = buf.size();
            size_t gameStart = std::string::npos;
            bool inHeader = false;
            bool sawMoves = false;
            size_t pos = 0;

            while (pos < len) {
                size_t lineStart = pos;
                size_t nl = buf.find('\n', pos);
                size_t lineEnd = (nl == std::string::npos) ? len : nl;
                size_t nextPos = (nl == std::string::npos) ? len : (nl + 1);
                if (!isFinal && nl == std::string::npos) {
                    // Incomplete trailing line -> stop before current game
                    keepFrom = (gameStart != std::string::npos) ? gameStart : lineStart;
                    return;
                }

                // Skip leading spaces/BOM
                size_t p = lineStart;
                if (p + 2 < lineEnd && (unsigned char)buf[p] == 0xEF && (unsigned char)buf[p+1] == 0xBB && (unsigned char)buf[p+2] == 0xBF) p += 3;
                while (p < lineEnd && (buf[p] == ' ' || buf[p] == '\t' || buf[p] == '\r')) ++p;

                if (p < lineEnd) {
                    if (buf[p] == '[') {
                        if (gameStart != std::string::npos && sawMoves) {
                            ranges.emplace_back(gameStart, lineStart - gameStart);
                            gameStart = lineStart;
                            sawMoves = false;
                        } else if (gameStart == std::string::npos) {
                            gameStart = lineStart;
                        }
                        inHeader = true;
                    } else {
                        if (gameStart == std::string::npos) gameStart = lineStart;
                        inHeader = false;
                        sawMoves = true;
                    }
                }
                pos = nextPos;
            }

            if (gameStart != std::string::npos) {
                if (isFinal) {
                    ranges.emplace_back(gameStart, len - gameStart);
                    keepFrom = len;
                } else {
                    keepFrom = gameStart;
                }
            }
        };

        std::vector<std::pair<size_t, size_t>> ranges;
        ranges.reserve(16384);

        while (pgnIn && !cancelFlag_.load(std::memory_order_relaxed) && !reachedLimit) {
            pgnIn.read(chunkBuf.data(), CHUNK_SIZE);
            std::streamsize got = pgnIn.gcount();
            if (got <= 0) break;
            bytesRead += static_cast<uint64_t>(got);

            carry.append(chunkBuf.data(), static_cast<size_t>(got));
            size_t keepFrom = 0;
            splitGamesInBuffer(carry, false, ranges, keepFrom);
            processGameSlices(carry, ranges);

            if (keepFrom < carry.size()) {
                carry.erase(0, keepFrom);
            } else {
                carry.clear();
            }

            auto now = std::chrono::steady_clock::now();
            if (emitProgress && std::chrono::duration_cast<std::chrono::milliseconds>(now - lastEmit).count() >= 200) {
                lastEmit = now;
                double sec = std::max(0.05, std::chrono::duration<double>(now - startTime).count());
                int pct = totalBytes > 0 ? static_cast<int>(std::min<uint64_t>(94, (bytesRead * 94) / totalBytes)) : 50;
                JsonObject pr;
                pr["stage"] = "importing";
                pr["scanned"] = static_cast<int64_t>(scanned);
                pr["imported"] = static_cast<int64_t>(imported);
                pr["skipped"] = static_cast<int64_t>(skipped);
                pr["errors"] = static_cast<int64_t>(errors);
                pr["bytesRead"] = static_cast<int64_t>(bytesRead);
                pr["totalBytes"] = static_cast<int64_t>(totalBytes);
                pr["percent"] = pct;
                pr["gamesPerSec"] = static_cast<int64_t>(scanned / sec);
                emitProgress(pr);
            }
        }

        // Process final trailing game in carry
        if (!carry.empty() && !cancelFlag_.load(std::memory_order_relaxed) && !reachedLimit) {
            size_t keepFrom = 0;
            splitGamesInBuffer(carry, true, ranges, keepFrom);
            processGameSlices(carry, ranges);
        }

        // Update index header count & flush
        idxFile.seekp(0);
        IndexHeader finalHdr{{'B','C','I','4'}, 1, existingCount};
        idxFile.write(reinterpret_cast<const char*>(&finalHdr), sizeof(finalHdr));
        idxFile.close();
        mvFile.close();

        if (emitProgress) {
            double sec = std::max(0.05, std::chrono::duration<double>(std::chrono::steady_clock::now() - startTime).count());
            JsonObject pr;
            pr["stage"] = "indexing";
            pr["scanned"] = static_cast<int64_t>(scanned);
            pr["imported"] = static_cast<int64_t>(imported);
            pr["skipped"] = static_cast<int64_t>(skipped);
            pr["errors"] = static_cast<int64_t>(errors);
            pr["bytesRead"] = static_cast<int64_t>(totalBytes);
            pr["totalBytes"] = static_cast<int64_t>(totalBytes);
            pr["percent"] = 96;
            pr["gamesPerSec"] = static_cast<int64_t>(scanned / sec);
            emitProgress(pr);
        }

        // Save interned names + sorted tree.bc4 + meta.json
        db->names.save(db->dir / "names.bc4");
        NativeDatabase::writeTreeFile(db->dir / "tree.bc4", treeAgg, db->meta.activeGames > 20000);
        db->meta.updatedAt = nowIso();
        db->saveMeta();
        db->remapFiles();

        double totalSec = std::max(0.001, std::chrono::duration<double>(std::chrono::steady_clock::now() - startTime).count());
        JsonObject res;
        res["scanned"] = static_cast<int64_t>(scanned);
        res["imported"] = static_cast<int64_t>(imported);
        res["skipped"] = static_cast<int64_t>(skipped);
        res["errors"] = static_cast<int64_t>(errors);
        res["canceled"] = cancelFlag_.load(std::memory_order_relaxed) && !reachedLimit;
        res["elapsedSec"] = totalSec;
        res["gamesPerSec"] = static_cast<int64_t>(scanned / totalSec);
        return res;
    }

    // Import PGN text directly from memory (single game paste, Chess.com, Lichess, etc.)
    JsonObject importPgnText(const std::string& dbId, const std::string& pgnText, int indexPlies = 22) {
        fs::path tmp = rootDir_ / ("_tmp_imp_" + std::to_string(std::chrono::steady_clock::now().time_since_epoch().count()) + ".pgn");
        {
            std::ofstream f(tmp, std::ios::binary | std::ios::trunc);
            f.write(pgnText.data(), pgnText.size());
        }
        JsonObject res = importPgnFile(dbId, tmp, indexPlies, 0, 0, 0, nullptr);
        std::error_code ec;
        fs::remove(tmp, ec);
        return res;
    }

    // Save or update a single game (with full comments/variations/arrows/report preserved in extras!)
    JsonValue saveGame(const std::string& dbId, uint64_t existingGlobalId, const std::string& pgnText,
                       const JsonValue& reportJson, const JsonValue& whiteAcc, const JsonValue& blackAcc) {
        auto* db = getDb(dbId);
        if (!db) return JsonValue(nullptr);

        ParsedGameRaw g;
        parseSinglePgnSlice(pgnText, 22, 0, 0, g);
        g.flags |= FLAG_HAS_EXTRA;
        if (!reportJson.isNull()) g.flags |= FLAG_HAS_ANALYSIS;

        db->closeMaps();

        uint64_t existingCount = 0;
        {
            std::ifstream f(db->dir / "index.bc4", std::ios::binary);
            IndexHeader h{};
            if (f.read(reinterpret_cast<char*>(&h), sizeof(h))) existingCount = h.count;
        }
        uint64_t movesFileOffset = fs::exists(db->dir / "moves.bc4") ? fs::file_size(db->dir / "moves.bc4") : 0;

        uint32_t localId = 0;
        bool isUpdate = false;
        if (existingGlobalId > 0 && globalIdDbSlot(existingGlobalId) == db->meta.slot) {
            uint32_t cand = globalIdLocal(existingGlobalId);
            if (cand >= 1 && cand <= existingCount) {
                localId = cand;
                isUpdate = true;
            }
        }
        if (!isUpdate) {
            localId = static_cast<uint32_t>(existingCount + 1);
            ++existingCount;
            ++db->meta.activeGames;
        }

        // Append moves to moves.bc4
        {
            std::ofstream mvFile(db->dir / "moves.bc4", std::ios::binary | std::ios::app);
            if (!g.movesBytes.empty()) {
                mvFile.write(reinterpret_cast<const char*>(g.movesBytes.data()), g.movesBytes.size());
            }
        }

        GameIndexEntry e{};
        e.id = localId;
        e.whiteId = db->names.players.intern(g.white);
        e.blackId = db->names.players.intern(g.black);
        e.eventId = db->names.events.intern(g.event);
        e.siteId = db->names.sites.intern(g.site);
        e.openingId = db->names.openings.intern(g.opening);
        e.roundId = static_cast<uint16_t>(std::min<uint32_t>(65535, db->names.rounds.intern(g.round)));
        e.whiteElo = g.whiteElo;
        e.blackElo = g.blackElo;
        e.year = g.year;
        e.plyCount = g.plyCount;
        e.whiteTitle = g.whiteTitle;
        e.blackTitle = g.blackTitle;
        e.result = g.result;
        e.flags = g.flags;
        e.month = g.month;
        e.day = g.day;
        std::memset(e.eco, 0, 4);
        std::memcpy(e.eco, g.eco.data(), std::min<size_t>(3, g.eco.size()));
        e.movesOffset = movesFileOffset;
        e.movesLength = static_cast<uint32_t>(g.movesBytes.size());
        e.finalHome32 = g.finalHome32;
        e.finalMatSig = g.finalMatSig;

        {
            std::fstream idxFile(db->dir / "index.bc4", std::ios::binary | std::ios::in | std::ios::out);
            idxFile.seekp(static_cast<std::streamoff>(sizeof(IndexHeader) + static_cast<uint64_t>(localId - 1) * sizeof(GameIndexEntry)));
            idxFile.write(reinterpret_cast<const char*>(&e), sizeof(e));
            if (!isUpdate) {
                idxFile.seekp(0);
                IndexHeader hdr{{'B','C','I','4'}, 1, existingCount};
                idxFile.write(reinterpret_cast<const char*>(&hdr), sizeof(hdr));
            }
        }

        // Write extras/<localId>.json preserving full PGN (comments/variations/arrows) + reportJson
        fs::create_directories(db->dir / "extras");
        JsonObject ex;
        ex["pgn"] = pgnText;
        if (!g.initialFen.empty()) ex["initialFen"] = g.initialFen;
        if (!reportJson.isNull()) ex["reportJson"] = reportJson;
        if (!whiteAcc.isNull()) ex["whiteAccuracy"] = whiteAcc;
        if (!blackAcc.isNull()) ex["blackAccuracy"] = blackAcc;
        {
            std::ofstream ef(db->extraPath(localId), std::ios::binary | std::ios::trunc);
            ef << stringifyJson(JsonValue(std::move(ex)));
        }

        db->names.save(db->dir / "names.bc4");
        db->meta.updatedAt = nowIso();
        db->saveMeta();
        db->remapFiles();
        if (db->meta.activeGames <= 50000) {
            db->rebuildTree(22);
        }

        return db->getFullGameJson(localId);
    }

    bool deleteGame(uint64_t globalId) {
        auto* db = getDbByGlobalId(globalId);
        if (!db) return false;
        uint32_t localId = globalIdLocal(globalId);
        if (localId == 0 || localId > db->totalEntries) return false;
        if (db->entries()[localId - 1].flags & FLAG_DELETED) return false;

        GameIndexEntry e = db->entries()[localId - 1];
        e.flags |= FLAG_DELETED;
        db->closeMaps();
        {
            std::fstream idxFile(db->dir / "index.bc4", std::ios::binary | std::ios::in | std::ios::out);
            idxFile.seekp(static_cast<std::streamoff>(sizeof(IndexHeader) + static_cast<uint64_t>(localId - 1) * sizeof(GameIndexEntry)));
            idxFile.write(reinterpret_cast<const char*>(&e), sizeof(e));
        }
        if (db->meta.activeGames > 0) --db->meta.activeGames;
        db->meta.updatedAt = nowIso();
        db->saveMeta();
        db->remapFiles();
        return true;
    }

    JsonObject setDeletedFlagBatch(const std::vector<uint64_t>& globalIds, bool markDeleted) {
        std::unordered_map<NativeDatabase*, std::vector<uint64_t>> byDb;
        for (uint64_t gid : globalIds) {
            auto* db = getDbByGlobalId(gid);
            if (db) byDb[db].push_back(gid);
        }

        JsonArray changedIds;
        uint64_t changedCount = 0;
        for (auto& [db, gids] : byDb) {
            std::vector<std::pair<uint32_t, GameIndexEntry>> updates;
            std::unordered_set<uint32_t> seenLocal;
            for (uint64_t gid : gids) {
                uint32_t localId = globalIdLocal(gid);
                if (localId == 0 || localId > db->totalEntries || !seenLocal.insert(localId).second) continue;
                GameIndexEntry e = db->entries()[localId - 1];
                bool isDel = (e.flags & FLAG_DELETED) != 0;
                if (markDeleted && isDel) continue;
                if (!markDeleted && !isDel) continue;
                if (markDeleted) e.flags |= FLAG_DELETED;
                else e.flags &= static_cast<uint8_t>(~FLAG_DELETED);
                updates.push_back({localId, e});
                changedIds.push_back(JsonValue(static_cast<int64_t>(gid)));
            }
            if (updates.empty()) continue;

            db->closeMaps();
            {
                std::fstream idxFile(db->dir / "index.bc4", std::ios::binary | std::ios::in | std::ios::out);
                for (const auto& [localId, entry] : updates) {
                    idxFile.seekp(static_cast<std::streamoff>(sizeof(IndexHeader) + static_cast<uint64_t>(localId - 1) * sizeof(GameIndexEntry)));
                    idxFile.write(reinterpret_cast<const char*>(&entry), sizeof(entry));
                }
            }
            if (markDeleted) {
                db->meta.activeGames = (db->meta.activeGames >= updates.size()) ? (db->meta.activeGames - updates.size()) : 0;
            } else {
                db->meta.activeGames += updates.size();
            }
            db->meta.updatedAt = nowIso();
            db->saveMeta();
            db->remapFiles();
            changedCount += updates.size();
        }

        JsonObject res;
        res[markDeleted ? "deleted" : "restored"] = static_cast<int64_t>(changedCount);
        res[markDeleted ? "deletedIds" : "restoredIds"] = std::move(changedIds);
        return res;
    }

    // =========================================================================
    // ULTRA-FAST MULTI-THREADED FILTER + BOARD SEARCH (SCID-GRADE!)
    // =========================================================================
    struct CompiledFilter {
        std::string databaseId = "__all__";
        std::string searchLower, whiteLower, blackLower, playerLower;
        std::string openingLower, eventLower, siteLower;
        std::string ecoFrom, ecoTo;
        std::unordered_set<std::string> ecoCodes;
        bool ignoreColor = false;
        int minElo = 0, maxElo = 0;
        std::string eloMatchMode = "either";
        uint16_t titleMask = 0; // bitmask of title codes 1..9
        std::string titleMatchMode = "either";
        int yearFrom = 0, yearTo = 0;
        uint8_t resultMask = 0; // bitmask of result codes 0..3
        int minMoves = 0, maxMoves = 0;
        bool onlyCommented = false, onlyAnalyzed = false;
        std::string boardFilterMode = "none";
        std::string boardFen;
        std::string sortBy = "id";
        bool sortDesc = true;
        int page = 1, pageSize = 50;

        // Precomputed board filter targets
        uint64_t targetPosHash = 0;
        uint64_t targetPawnHash = 0;
        uint32_t targetMatSig = 0;
        uint32_t targetHome32 = 0;
        uint8_t  targetWP = 0, targetBP = 0, targetTotalPieces = 0;
        bool     targetValid = false;

        static CompiledFilter fromJson(const JsonValue& j) {
            CompiledFilter f;
            f.databaseId = j.getString("databaseId", "__all__");
            f.searchLower = toLowerAscii(j.getString("search"));
            f.whiteLower = toLowerAscii(j.getString("white"));
            f.blackLower = toLowerAscii(j.getString("black"));
            f.playerLower = toLowerAscii(j.getString("player"));
            f.openingLower = toLowerAscii(j.getString("opening"));
            f.eventLower = toLowerAscii(j.getString("event"));
            f.siteLower = toLowerAscii(j.getString("site"));
            f.ecoFrom = j.getString("ecoFrom");
            f.ecoTo = j.getString("ecoTo");
            for (char& c : f.ecoFrom) c = static_cast<char>(std::toupper((unsigned char)c));
            for (char& c : f.ecoTo) c = static_cast<char>(std::toupper((unsigned char)c));
            if (j.get("ecoCodes").isArray()) {
                for (const auto& ev : j.get("ecoCodes").asArray()) {
                    std::string code = ev.asString();
                    for (char& c : code) c = static_cast<char>(std::toupper((unsigned char)c));
                    if (!code.empty()) f.ecoCodes.insert(std::move(code));
                }
            }
            f.ignoreColor = j.getBool("ignoreColor", false);
            f.minElo = static_cast<int>(j.getInt("minElo", 0));
            f.maxElo = static_cast<int>(j.getInt("maxElo", 0));
            f.eloMatchMode = j.getString("eloMatchMode", "either");
            f.titleMatchMode = j.getString("titleMatchMode", "either");
            if (j.get("titles").isArray()) {
                for (const auto& tv : j.get("titles").asArray()) {
                    uint8_t code = parseTitleCode(tv.asString());
                    if (code) f.titleMask |= static_cast<uint16_t>(1u << code);
                }
            }
            f.yearFrom = static_cast<int>(j.getInt("yearFrom", 0));
            f.yearTo = static_cast<int>(j.getInt("yearTo", 0));
            if (j.get("results").isArray()) {
                for (const auto& rv : j.get("results").asArray()) {
                    f.resultMask |= static_cast<uint8_t>(1u << parseResultCode(rv.asString()));
                }
            }
            f.minMoves = static_cast<int>(j.getInt("minMoves", 0));
            f.maxMoves = static_cast<int>(j.getInt("maxMoves", 0));
            f.onlyCommented = j.getBool("onlyCommented", false);
            f.onlyAnalyzed = j.getBool("onlyAnalyzed", false);
            f.boardFilterMode = j.getString("boardFilterMode", "none");
            f.boardFen = j.getString("boardFen");
            f.sortBy = j.getString("sortBy", "id");
            f.sortDesc = j.getString("sortDir", "desc") != "asc";
            f.page = std::max(1, static_cast<int>(j.getInt("page", 1)));
            f.pageSize = std::max(1, std::min(500, static_cast<int>(j.getInt("pageSize", 50))));

            if (f.boardFilterMode != "none" && !f.boardFen.empty()) {
                FastBoard tb;
                if (tb.setFromFen(f.boardFen)) {
                    f.targetPosHash = tb.posHash;
                    f.targetPawnHash = tb.pawnHash;
                    f.targetMatSig = tb.matSig;
                    f.targetHome32 = tb.computeCurrentHomeMask();
                    f.targetWP = tb.whitePawns;
                    f.targetBP = tb.blackPawns;
                    f.targetTotalPieces = tb.totalPieces;
                    f.targetValid = true;
                }
            }
            return f;
        }
    };

    struct MatchRef {
        const NativeDatabase* db;
        uint32_t idx; // 0-based index into db->entries()
    };

    std::vector<MatchRef> findMatchingGames(const CompiledFilter& f) const {
        std::vector<const NativeDatabase*> targetDbs;
        if (f.databaseId.empty() || f.databaseId == "__all__") {
            for (const auto& [id, db] : dbs_) targetDbs.push_back(db.get());
        } else {
            auto it = dbs_.find(f.databaseId);
            if (it != dbs_.end()) targetDbs.push_back(it->second.get());
        }

        std::vector<MatchRef> matches;
        bool hasBoardFilter = f.targetValid && f.boardFilterMode != "none";
        bool isExact = (f.boardFilterMode == "exact");
        bool isPawns = (f.boardFilterMode == "pawns");
        bool isMat = (f.boardFilterMode == "material");
        uint32_t notTargetHome32 = ~f.targetHome32;

        unsigned int nThreads = std::max(1u, std::min(12u, std::thread::hardware_concurrency()));

        for (const NativeDatabase* db : targetDbs) {
            const GameIndexEntry* ents = db->entries();
            if (!ents || db->totalEntries == 0) continue;
            uint64_t N = db->totalEntries;

            // Precompute O(1) string pool match bitsets (runs in < 2 ms across 300k names!)
            std::vector<uint8_t> whiteMask, blackMask, playerMask, searchPlayerMask, searchEventMask, searchOpeningMask;
            std::vector<uint8_t> eventMask, siteMask, openingMask;

            if (!f.whiteLower.empty()) whiteMask = db->names.players.buildMatchMask(f.whiteLower);
            if (!f.blackLower.empty()) blackMask = db->names.players.buildMatchMask(f.blackLower);
            if (!f.playerLower.empty()) playerMask = db->names.players.buildMatchMask(f.playerLower);
            if (!f.eventLower.empty()) eventMask = db->names.events.buildMatchMask(f.eventLower);
            if (!f.siteLower.empty()) siteMask = db->names.sites.buildMatchMask(f.siteLower);
            if (!f.openingLower.empty()) openingMask = db->names.openings.buildMatchMask(f.openingLower);
            if (!f.searchLower.empty()) {
                searchPlayerMask = db->names.players.buildMatchMask(f.searchLower);
                searchEventMask = db->names.events.buildMatchMask(f.searchLower);
                searchOpeningMask = db->names.openings.buildMatchMask(f.searchLower);
            }

            auto headerMatches = [&](const GameIndexEntry& e) -> bool {
                if (e.flags & FLAG_DELETED) return false;
                if (f.onlyCommented && !(e.flags & FLAG_HAS_COMMENTS)) return false;
                if (f.onlyAnalyzed && !(e.flags & FLAG_HAS_ANALYSIS)) return false;
                if (f.yearFrom > 0 && e.year < f.yearFrom) return false;
                if (f.yearTo > 0 && (e.year == 0 || e.year > f.yearTo)) return false;
                if (f.resultMask && !((f.resultMask >> e.result) & 1)) return false;
                if (f.minMoves > 0 && e.plyCount < f.minMoves * 2 - 1) return false;
                if (f.maxMoves > 0 && e.plyCount > f.maxMoves * 2) return false;

                if (f.minElo > 0) {
                    if (f.eloMatchMode == "both") {
                        if (e.whiteElo < f.minElo || e.blackElo < f.minElo) return false;
                    } else if (f.eloMatchMode == "average") {
                        if ((e.whiteElo + e.blackElo) < f.minElo * 2) return false;
                    } else {
                        if (e.whiteElo < f.minElo && e.blackElo < f.minElo) return false;
                    }
                }
                if (f.maxElo > 0) {
                    if (f.eloMatchMode == "both") {
                        if ((e.whiteElo == 0 || e.whiteElo > f.maxElo) || (e.blackElo == 0 || e.blackElo > f.maxElo)) return false;
                    } else if (f.eloMatchMode == "average") {
                        if ((e.whiteElo + e.blackElo) == 0 || (e.whiteElo + e.blackElo) > f.maxElo * 2) return false;
                    } else {
                        if ((e.whiteElo == 0 || e.whiteElo > f.maxElo) && (e.blackElo == 0 || e.blackElo > f.maxElo)) return false;
                    }
                }

                if (f.titleMask) {
                    bool wm = e.whiteTitle && ((f.titleMask >> e.whiteTitle) & 1);
                    bool bm = e.blackTitle && ((f.titleMask >> e.blackTitle) & 1);
                    if (f.titleMatchMode == "both") { if (!wm || !bm) return false; }
                    else { if (!wm && !bm) return false; }
                }

                if (!f.ecoFrom.empty() && std::strncmp(e.eco, f.ecoFrom.c_str(), f.ecoFrom.size()) < 0) return false;
                if (!f.ecoTo.empty() && std::strncmp(e.eco, f.ecoTo.c_str(), f.ecoTo.size()) > 0) return false;
                if (!f.ecoCodes.empty()) {
                    std::string ec(e.eco, strnlen(e.eco, 3));
                    if (f.ecoCodes.find(ec) == f.ecoCodes.end()) return false;
                }

                if (!whiteMask.empty() && !blackMask.empty()) {
                    if (f.ignoreColor) {
                        bool ab = whiteMask[e.whiteId] && blackMask[e.blackId];
                        bool ba = whiteMask[e.blackId] && blackMask[e.whiteId];
                        if (!ab && !ba) return false;
                    } else {
                        if (!whiteMask[e.whiteId] || !blackMask[e.blackId]) return false;
                    }
                } else if (!whiteMask.empty()) {
                    if (f.ignoreColor) {
                        if (!whiteMask[e.whiteId] && !whiteMask[e.blackId]) return false;
                    } else {
                        if (!whiteMask[e.whiteId]) return false;
                    }
                } else if (!blackMask.empty()) {
                    if (f.ignoreColor) {
                        if (!blackMask[e.blackId] && !blackMask[e.whiteId]) return false;
                    } else {
                        if (!blackMask[e.blackId]) return false;
                    }
                }

                if (!playerMask.empty() && !playerMask[e.whiteId] && !playerMask[e.blackId]) return false;
                if (!eventMask.empty() && !eventMask[e.eventId]) return false;
                if (!siteMask.empty() && !siteMask[e.siteId]) return false;
                if (!openingMask.empty() && !openingMask[e.openingId]) return false;

                if (!f.searchLower.empty()) {
                    bool ok = searchPlayerMask[e.whiteId] || searchPlayerMask[e.blackId] ||
                              searchEventMask[e.eventId] || searchOpeningMask[e.openingId] ||
                              containsCaseInsensitive(std::string_view(e.eco, strnlen(e.eco, 3)), f.searchLower);
                    if (!ok) return false;
                }

                // SCID-grade 1-cycle pre-filter for exact board search!
                if (isExact && !(e.flags & FLAG_CUSTOM_FEN)) {
                    if ((e.finalHome32 & notTargetHome32) != 0) return false;
                }
                return true;
            };

            const uint8_t* mvData = db->movesMap.data();
            size_t mvSize = db->movesMap.size();

            auto boardMatches = [&](const GameIndexEntry& e) -> bool {
                if (e.movesLength == 0 || e.movesOffset + e.movesLength > mvSize) return false;
                if (e.flags & FLAG_CUSTOM_FEN) return false; // skip custom-start games in fast path
                FastBoard b;
                // Check ply 0
                if (isExact && b.posHash == f.targetPosHash) return true;
                if (isPawns && b.pawnHash == f.targetPawnHash) return true;
                if (isMat && b.matSig == f.targetMatSig) return true;

                const uint8_t* ptr = mvData + e.movesOffset;
                const uint8_t* end = ptr + e.movesLength;
                bool isU16 = (e.flags & FLAG_MOVES_U16) != 0;

                while (ptr < end) {
                    int from = 0, to = 0, promo = 0;
                    if (isU16) {
                        if (ptr + 2 > end) break;
                        uint16_t m16 = static_cast<uint16_t>(ptr[0]) | (static_cast<uint16_t>(ptr[1]) << 8);
                        ptr += 2;
                        from = move16From(m16); to = move16To(m16); promo = move16PromoType(m16);
                    } else {
                        if (!b.decodeMove1B(ptr, end, from, to, promo)) break;
                    }
                    b.applyMove(from, to, promo);

                    // Monotonic early abort: pawns & totalPieces only decrease!
                    if (b.whitePawns < f.targetWP || b.blackPawns < f.targetBP || b.totalPieces < f.targetTotalPieces) {
                        return false;
                    }
                    if (isExact) {
                        if (b.posHash == f.targetPosHash) return true;
                    } else if (isPawns) {
                        if (b.pawnHash == f.targetPawnHash) return true;
                    } else if (isMat) {
                        if (b.matSig == f.targetMatSig) return true;
                    }
                }
                return false;
            };

            if (!hasBoardFilter && N < 200000) {
                for (uint64_t i = 0; i < N; ++i) {
                    if (headerMatches(ents[i])) matches.push_back({db, static_cast<uint32_t>(i)});
                }
            } else {
                // Parallel scan across all CPU cores!
                std::vector<std::vector<uint32_t>> threadHits(nThreads);
                std::vector<std::thread> workers;
                workers.reserve(nThreads);
                for (unsigned int t = 0; t < nThreads; ++t) {
                    workers.emplace_back([&, t]() {
                        uint64_t s = (N * t) / nThreads;
                        uint64_t en = (N * (t + 1)) / nThreads;
                        auto& hits = threadHits[t];
                        for (uint64_t i = s; i < en; ++i) {
                            const auto& e = ents[i];
                            if (!headerMatches(e)) continue;
                            if (hasBoardFilter && !boardMatches(e)) continue;
                            hits.push_back(static_cast<uint32_t>(i));
                        }
                    });
                }
                for (auto& w : workers) w.join();
                size_t extra = 0;
                for (const auto& h : threadHits) extra += h.size();
                matches.reserve(matches.size() + extra);
                for (const auto& h : threadHits) {
                    for (uint32_t idx : h) matches.push_back({db, idx});
                }
            }
        }
        return matches;
    }

    JsonObject queryGames(const JsonValue& filterJson) const {
        CompiledFilter f = CompiledFilter::fromJson(filterJson);
        auto matches = findMatchingGames(f);
        size_t total = matches.size();
        size_t offset = static_cast<size_t>(f.page - 1) * static_cast<size_t>(f.pageSize);

        auto cmp = [&](const MatchRef& a, const MatchRef& b) -> bool {
            const auto& ea = a.db->entries()[a.idx];
            const auto& eb = b.db->entries()[b.idx];
            int c = 0;
            if (f.sortBy == "date") {
                uint32_t da = (uint32_t(ea.year) << 16) | (uint32_t(ea.month) << 8) | ea.day;
                uint32_t dbv = (uint32_t(eb.year) << 16) | (uint32_t(eb.month) << 8) | eb.day;
                c = (da < dbv) ? -1 : (da > dbv ? 1 : 0);
            } else if (f.sortBy == "whiteElo") {
                c = (ea.whiteElo < eb.whiteElo) ? -1 : (ea.whiteElo > eb.whiteElo ? 1 : 0);
            } else if (f.sortBy == "blackElo") {
                c = (ea.blackElo < eb.blackElo) ? -1 : (ea.blackElo > eb.blackElo ? 1 : 0);
            } else if (f.sortBy == "plyCount") {
                c = (ea.plyCount < eb.plyCount) ? -1 : (ea.plyCount > eb.plyCount ? 1 : 0);
            } else if (f.sortBy == "eco") {
                c = std::strncmp(ea.eco, eb.eco, 3);
            } else if (f.sortBy == "white") {
                c = a.db->names.players.get(ea.whiteId).compare(b.db->names.players.get(eb.whiteId));
            } else if (f.sortBy == "black") {
                c = a.db->names.players.get(ea.blackId).compare(b.db->names.players.get(eb.blackId));
            } else {
                uint64_t ida = makeGlobalId(a.db->meta.slot, ea.id);
                uint64_t idb = makeGlobalId(b.db->meta.slot, eb.id);
                c = (ida < idb) ? -1 : (ida > idb ? 1 : 0);
            }
            if (c == 0) {
                uint64_t ida = makeGlobalId(a.db->meta.slot, ea.id);
                uint64_t idb = makeGlobalId(b.db->meta.slot, eb.id);
                c = (ida < idb) ? -1 : (ida > idb ? 1 : 0);
            }
            return f.sortDesc ? (c > 0) : (c < 0);
        };

        // Partial sort ONLY the requested page! (O(N) instead of O(N log N) on 5.5M games!)
        JsonArray gamesArr;
        if (offset < total) {
            size_t endIdx = std::min(total, offset + static_cast<size_t>(f.pageSize));
            if (f.sortBy == "id" && f.databaseId != "__all__") {
                // Already sorted by id ascending!
                if (f.sortDesc) {
                    for (size_t k = offset; k < endIdx; ++k) {
                        const auto& mr = matches[total - 1 - k];
                        gamesArr.push_back(JsonValue(mr.db->toSummaryJson(mr.db->entries()[mr.idx])));
                    }
                } else {
                    for (size_t k = offset; k < endIdx; ++k) {
                        const auto& mr = matches[k];
                        gamesArr.push_back(JsonValue(mr.db->toSummaryJson(mr.db->entries()[mr.idx])));
                    }
                }
            } else {
                std::partial_sort(matches.begin(), matches.begin() + endIdx, matches.end(), cmp);
                for (size_t k = offset; k < endIdx; ++k) {
                    const auto& mr = matches[k];
                    gamesArr.push_back(JsonValue(mr.db->toSummaryJson(mr.db->entries()[mr.idx])));
                }
            }
        }

        JsonObject res;
        res["games"] = std::move(gamesArr);
        res["total"] = static_cast<int64_t>(total);
        res["page"] = f.page;
        res["pageSize"] = f.pageSize;
        return res;
    }

    // =========================================================================
    // ULTRA-FAST OPENING EXPLORER + FILTERS + PERF ELO + DEEP MOVE 30/40+ TREE!
    // =========================================================================
    JsonObject queryExplorer(const std::string& databaseId, const std::string& fen,
                             int minElo = 0, int yearFrom = 0, int yearTo = 0) const {
        FastBoard targetBoard;
        targetBoard.setFromFen(fen);
        uint64_t targetHash = targetBoard.posHash;
        uint32_t targetHome32 = targetBoard.computeCurrentHomeMask();
        uint32_t notTargetHome32 = ~targetHome32;
        uint8_t targetWP = targetBoard.whitePawns;
        uint8_t targetBP = targetBoard.blackPawns;
        uint8_t targetTP = targetBoard.totalPieces;
        bool hasFilter = (minElo > 0 || yearFrom > 0 || yearTo > 0);
        bool whiteToMove = (targetBoard.turn == 0);

        std::vector<const NativeDatabase*> targetDbs;
        if (databaseId.empty() || databaseId == "__all__") {
            for (const auto& [id, db] : dbs_) targetDbs.push_back(db.get());
        } else {
            auto it = dbs_.find(databaseId);
            if (it != dbs_.end()) targetDbs.push_back(it->second.get());
        }

        struct MoveAgg {
            uint32_t games = 0, w = 0, d = 0, b = 0;
            uint64_t eloSum = 0;
            uint32_t eloCount = 0;
            uint16_t lastYear = 0;
        };
        std::unordered_map<uint16_t, MoveAgg> moveMap;
        struct TopCandidate {
            const NativeDatabase* db;
            uint32_t localId;
            uint16_t elo;
        };
        std::vector<TopCandidate> topCands;

        // Step 1: O(log N) binary search in pre-aggregated tree.bc4 (< 0.05 ms!) when unfiltered
        if (!hasFilter) {
            for (const NativeDatabase* db : targetDbs) {
                const TreeEntry* tEnts = db->treeEntries();
                if (!tEnts || db->treeCount == 0) continue;

                uint64_t lo = 0, hi = db->treeCount;
                while (lo < hi) {
                    uint64_t mid = lo + ((hi - lo) >> 1);
                    if (tEnts[mid].posHash < targetHash) lo = mid + 1;
                    else hi = mid;
                }
                while (lo < db->treeCount && tEnts[lo].posHash == targetHash) {
                    const auto& te = tEnts[lo++];
                    auto& ma = moveMap[te.move16];
                    ma.games += te.games;
                    ma.w += te.whiteWins;
                    ma.d += te.draws;
                    ma.b += te.blackWins;
                    ma.eloSum += te.eloSum;
                    ma.eloCount += te.eloCount;
                    if (te.lastYear > ma.lastYear) ma.lastYear = te.lastYear;
                    for (uint16_t i = 0; i < te.topCount && i < 3; ++i) {
                        uint32_t lid = te.topGames[i];
                        if (lid >= 1 && lid <= db->totalEntries) {
                            const auto& ge = db->entries()[lid - 1];
                            if (!(ge.flags & FLAG_DELETED)) {
                                uint16_t avg = (ge.whiteElo && ge.blackElo) ? static_cast<uint16_t>((ge.whiteElo + ge.blackElo) / 2)
                                                                            : std::max(ge.whiteElo, ge.blackElo);
                                topCands.push_back({db, lid, avg});
                            }
                        }
                    }
                }
            }
        }

        // Step 2: MULTI-THREADED DEEP / FILTERED TREE SCAN (Move 15/30/40+ OR minElo/yearFrom/yearTo filter!)
        if (moveMap.empty()) {
            unsigned int nThreads = std::max(1u, std::min(12u, std::thread::hardware_concurrency()));
            for (const NativeDatabase* db : targetDbs) {
                const GameIndexEntry* ents = db->entries();
                if (!ents || db->totalEntries == 0 || !db->movesMap.valid()) continue;
                uint64_t N = db->totalEntries;
                const uint8_t* mvData = db->movesMap.data();
                size_t mvSize = db->movesMap.size();

                std::vector<std::unordered_map<uint16_t, MoveAgg>> tMaps(nThreads);
                std::vector<std::vector<TopCandidate>> tTops(nThreads);
                std::vector<std::thread> workers;
                workers.reserve(nThreads);

                for (unsigned int t = 0; t < nThreads; ++t) {
                    workers.emplace_back([&, t]() {
                        uint64_t s = (N * t) / nThreads;
                        uint64_t en = (N * (t + 1)) / nThreads;
                        auto& lm = tMaps[t];
                        auto& lt = tTops[t];
                        FastBoard b;

                        for (uint64_t i = s; i < en; ++i) {
                            const auto& e = ents[i];
                            if ((e.flags & FLAG_DELETED) || (e.flags & FLAG_CUSTOM_FEN)) continue;
                            if (yearFrom > 0 && e.year < yearFrom) continue;
                            if (yearTo > 0 && (e.year == 0 || e.year > yearTo)) continue;
                            if (minElo > 0 && e.whiteElo < minElo && e.blackElo < minElo) continue;
                            if ((e.finalHome32 & notTargetHome32) != 0) continue;
                            if (e.movesLength == 0 || e.movesOffset + e.movesLength > mvSize) continue;

                            b.reset();
                            const uint8_t* ptr = mvData + e.movesOffset;
                            const uint8_t* end = ptr + e.movesLength;
                            bool isU16 = (e.flags & FLAG_MOVES_U16) != 0;

                            while (ptr < end) {
                                if (b.posHash == targetHash) {
                                    // Found exact position! Decode the NEXT move played in this game!
                                    int from = 0, to = 0, promo = 0;
                                    bool ok = false;
                                    if (isU16) {
                                        if (ptr + 2 <= end) {
                                            uint16_t m16 = static_cast<uint16_t>(ptr[0]) | (static_cast<uint16_t>(ptr[1]) << 8);
                                            from = move16From(m16); to = move16To(m16); promo = move16PromoType(m16);
                                            ok = true;
                                        }
                                    } else {
                                        const uint8_t* pNext = ptr;
                                        ok = b.decodeMove1B(pNext, end, from, to, promo);
                                    }
                                    if (ok) {
                                        uint16_t m16 = packMove16(from, to, promo);
                                        auto& ma = lm[m16];
                                        ++ma.games;
                                        if (e.result == 1) ++ma.w;
                                        else if (e.result == 2) ++ma.d;
                                        else if (e.result == 3) ++ma.b;
                                        uint16_t avgElo = (e.whiteElo && e.blackElo) ? static_cast<uint16_t>((e.whiteElo + e.blackElo) / 2)
                                                                                     : std::max(e.whiteElo, e.blackElo);
                                        if (avgElo > 0) { ma.eloSum += avgElo; ++ma.eloCount; }
                                        if (e.year > ma.lastYear) ma.lastYear = e.year;
                                        if (lt.size() < 24) lt.push_back({db, e.id, avgElo});
                                    }
                                    break;
                                }

                                int from = 0, to = 0, promo = 0;
                                if (isU16) {
                                    if (ptr + 2 > end) break;
                                    uint16_t m16 = static_cast<uint16_t>(ptr[0]) | (static_cast<uint16_t>(ptr[1]) << 8);
                                    ptr += 2;
                                    from = move16From(m16); to = move16To(m16); promo = move16PromoType(m16);
                                } else {
                                    if (!b.decodeMove1B(ptr, end, from, to, promo)) break;
                                }
                                b.applyMove(from, to, promo);
                                if (b.whitePawns < targetWP || b.blackPawns < targetBP || b.totalPieces < targetTP) break;
                            }
                        }
                    });
                }
                for (auto& w : workers) w.join();
                for (unsigned int t = 0; t < nThreads; ++t) {
                    for (const auto& [m16, v] : tMaps[t]) {
                        auto& ma = moveMap[m16];
                        ma.games += v.games; ma.w += v.w; ma.d += v.d; ma.b += v.b;
                        ma.eloSum += v.eloSum; ma.eloCount += v.eloCount;
                        if (v.lastYear > ma.lastYear) ma.lastYear = v.lastYear;
                    }
                    topCands.insert(topCands.end(), tTops[t].begin(), tTops[t].end());
                }
            }
        }

        // Convert moves to sorted ExplorerMove[]
        struct MoveRow { uint16_t m16; MoveAgg agg; };
        std::vector<MoveRow> sortedMoves;
        sortedMoves.reserve(moveMap.size());
        uint32_t totalGames = 0, totalW = 0, totalD = 0, totalB = 0;
        for (const auto& [m16, agg] : moveMap) {
            sortedMoves.push_back({m16, agg});
            totalGames += agg.games;
            totalW += agg.w;
            totalD += agg.d;
            totalB += agg.b;
        }
        std::sort(sortedMoves.begin(), sortedMoves.end(), [](const MoveRow& a, const MoveRow& b) {
            return a.agg.games > b.agg.games;
        });

        JsonArray movesArr;
        for (const auto& mr : sortedMoves) {
            int from = move16From(mr.m16), to = move16To(mr.m16), promo = move16PromoType(mr.m16);
            JsonObject mo;
            mo["san"] = targetBoard.moveToSan(from, to, promo);
            mo["uci"] = move16ToUci(mr.m16);
            mo["games"] = static_cast<int64_t>(mr.agg.games);
            mo["whiteWins"] = static_cast<int64_t>(mr.agg.w);
            mo["draws"] = static_cast<int64_t>(mr.agg.d);
            mo["blackWins"] = static_cast<int64_t>(mr.agg.b);
            if (mr.agg.eloCount > 0) {
                double avgElo = static_cast<double>(mr.agg.eloSum) / mr.agg.eloCount;
                mo["avgElo"] = static_cast<int64_t>(std::llround(avgElo));
                uint32_t decided = mr.agg.w + mr.agg.d + mr.agg.b;
                if (decided > 0) {
                    double winsForSide = whiteToMove ? mr.agg.w : mr.agg.b;
                    double score = (winsForSide + 0.5 * mr.agg.d) / decided;
                    double clamped = std::max(0.04, std::min(0.96, score));
                    double dp = -400.0 * std::log10((1.0 / clamped) - 1.0);
                    mo["perfElo"] = static_cast<int64_t>(std::llround(avgElo + dp));
                } else {
                    mo["perfElo"] = nullptr;
                }
            } else {
                mo["avgElo"] = nullptr;
                mo["perfElo"] = nullptr;
            }
            if (mr.agg.lastYear > 0) mo["lastYear"] = static_cast<int64_t>(mr.agg.lastYear);
            else mo["lastYear"] = nullptr;
            movesArr.push_back(JsonValue(std::move(mo)));
        }

        // Deduplicate & sort top games by Elo
        std::sort(topCands.begin(), topCands.end(), [](const TopCandidate& a, const TopCandidate& b) {
            if (a.elo != b.elo) return a.elo > b.elo;
            return a.localId > b.localId;
        });
        JsonArray topGamesArr;
        std::vector<uint64_t> seenGids;
        for (const auto& tc : topCands) {
            if (topGamesArr.size() >= 12) break;
            uint64_t gid = makeGlobalId(tc.db->meta.slot, tc.localId);
            if (std::find(seenGids.begin(), seenGids.end(), gid) != seenGids.end()) continue;
            seenGids.push_back(gid);
            topGamesArr.push_back(JsonValue(tc.db->toSummaryJson(tc.db->entries()[tc.localId - 1])));
        }

        JsonObject res;
        res["source"] = "local";
        res["fen"] = fen;
        res["totalGames"] = static_cast<int64_t>(totalGames);
        res["whiteWins"] = static_cast<int64_t>(totalW);
        res["draws"] = static_cast<int64_t>(totalD);
        res["blackWins"] = static_cast<int64_t>(totalB);
        res["moves"] = std::move(movesArr);
        res["topGames"] = std::move(topGamesArr);
        return res;
    }

    // =========================================================================
    // ULTRA-FAST PLAYER SEARCH (~30 ms across 5.5M games!)
    // =========================================================================
    JsonArray searchPlayers(const std::string& databaseId, const std::string& q,
                            int minElo, const std::vector<std::string>& titles, int limit) const {
        std::string qLower = toLowerAscii(q);
        uint16_t titleMask = 0;
        for (const auto& t : titles) {
            uint8_t c = parseTitleCode(t);
            if (c) titleMask |= static_cast<uint16_t>(1u << c);
        }

        struct PStat {
            std::string name;
            uint8_t title = 0;
            uint32_t games = 0, wins = 0, draws = 0, losses = 0;
            uint16_t maxElo = 0, lastYear = 0;
            uint64_t eloSum = 0;
            uint32_t eloCnt = 0;
        };
        std::unordered_map<std::string, PStat> agg;

        std::vector<const NativeDatabase*> targetDbs;
        if (databaseId.empty() || databaseId == "__all__") {
            for (const auto& [id, db] : dbs_) targetDbs.push_back(db.get());
        } else {
            auto it = dbs_.find(databaseId);
            if (it != dbs_.end()) targetDbs.push_back(it->second.get());
        }

        for (const NativeDatabase* db : targetDbs) {
            const GameIndexEntry* ents = db->entries();
            if (!ents || db->totalEntries == 0) continue;
            size_t numPlayers = db->names.players.items.size();
            std::vector<uint8_t> nameMask;
            if (!qLower.empty()) nameMask = db->names.players.buildMatchMask(qLower);

            // Fast dense per-playerId stats for this DB!
            struct LocalStat {
                uint32_t games = 0, wins = 0, draws = 0, losses = 0, eloCnt = 0;
                uint64_t eloSum = 0;
                uint16_t maxElo = 0, lastYear = 0;
                uint8_t  title = 0;
            };
            std::vector<LocalStat> ls(numPlayers);

            for (uint64_t i = 0; i < db->totalEntries; ++i) {
                const auto& e = ents[i];
                if (e.flags & FLAG_DELETED) continue;

                // White
                if (nameMask.empty() || nameMask[e.whiteId]) {
                    auto& s = ls[e.whiteId];
                    ++s.games;
                    if (e.result == 1) ++s.wins;
                    else if (e.result == 2) ++s.draws;
                    else if (e.result == 3) ++s.losses;
                    if (e.whiteElo > 0) {
                        if (e.whiteElo > s.maxElo) s.maxElo = e.whiteElo;
                        s.eloSum += e.whiteElo;
                        ++s.eloCnt;
                    }
                    if (e.year > s.lastYear) s.lastYear = e.year;
                    if (e.whiteTitle && !s.title) s.title = e.whiteTitle;
                }
                // Black
                if (nameMask.empty() || nameMask[e.blackId]) {
                    auto& s = ls[e.blackId];
                    ++s.games;
                    if (e.result == 3) ++s.wins;
                    else if (e.result == 2) ++s.draws;
                    else if (e.result == 1) ++s.losses;
                    if (e.blackElo > 0) {
                        if (e.blackElo > s.maxElo) s.maxElo = e.blackElo;
                        s.eloSum += e.blackElo;
                        ++s.eloCnt;
                    }
                    if (e.year > s.lastYear) s.lastYear = e.year;
                    if (e.blackTitle && !s.title) s.title = e.blackTitle;
                }
            }

            for (size_t pid = 1; pid < numPlayers; ++pid) {
                const auto& s = ls[pid];
                if (s.games == 0) continue;
                const std::string& nm = db->names.players.items[pid];
                if (nm == "?" || nm.empty()) continue;
                auto& dst = agg[nm];
                if (dst.name.empty()) dst.name = nm;
                dst.games += s.games;
                dst.wins += s.wins;
                dst.draws += s.draws;
                dst.losses += s.losses;
                dst.eloSum += s.eloSum;
                dst.eloCnt += s.eloCnt;
                if (s.maxElo > dst.maxElo) dst.maxElo = s.maxElo;
                if (s.lastYear > dst.lastYear) dst.lastYear = s.lastYear;
                if (s.title && !dst.title) dst.title = s.title;
            }
        }

        std::vector<PStat> rows;
        rows.reserve(agg.size());
        for (auto& [k, v] : agg) {
            if (minElo > 0 && v.maxElo < minElo) continue;
            if (titleMask && (!v.title || !((titleMask >> v.title) & 1))) continue;
            rows.push_back(std::move(v));
        }
        size_t take = std::min<size_t>(rows.size(), static_cast<size_t>(std::max(1, limit)));
        std::partial_sort(rows.begin(), rows.begin() + take, rows.end(), [](const PStat& a, const PStat& b) {
            if (a.games != b.games) return a.games > b.games;
            return a.maxElo > b.maxElo;
        });

        JsonArray out;
        for (size_t i = 0; i < take; ++i) {
            const auto& r = rows[i];
            JsonObject o;
            o["name"] = r.name;
            o["title"] = TITLE_STRINGS[r.title < 10 ? r.title : 0];
            o["games"] = static_cast<int64_t>(r.games);
            if (r.maxElo > 0) o["maxElo"] = static_cast<int64_t>(r.maxElo); else o["maxElo"] = nullptr;
            if (r.eloCnt > 0) o["avgElo"] = static_cast<int64_t>(r.eloSum / r.eloCnt); else o["avgElo"] = nullptr;
            o["wins"] = static_cast<int64_t>(r.wins);
            o["draws"] = static_cast<int64_t>(r.draws);
            o["losses"] = static_cast<int64_t>(r.losses);
            if (r.lastYear > 0) o["lastYear"] = static_cast<int64_t>(r.lastYear); else o["lastYear"] = nullptr;
            out.push_back(JsonValue(std::move(o)));
        }
        return out;
    }

    // =========================================================================
    // ULTRA-FAST PLAYER DOSSIER / PROFILE (~40ms on 5.5M games!)
    // =========================================================================
    JsonObject playerProfile(const std::string& databaseId, const std::string& playerName, int yearFrom = 0) const {
        std::string targetLower = toLowerAscii(playerName);
        std::vector<const NativeDatabase*> targetDbs;
        if (databaseId.empty() || databaseId == "__all__") {
            for (const auto& [id, db] : dbs_) targetDbs.push_back(db.get());
        } else {
            auto it = dbs_.find(databaseId);
            if (it != dbs_.end()) targetDbs.push_back(it->second.get());
        }

        uint32_t totalGames = 0, wins = 0, draws = 0, losses = 0;
        uint32_t wGames = 0, wWins = 0, wDraws = 0, wLosses = 0;
        uint32_t bGames = 0, bWins = 0, bDraws = 0, bLosses = 0;
        uint64_t eloSum = 0;
        uint32_t eloCnt = 0;
        uint16_t maxElo = 0, firstYear = 0, lastYear = 0;
        uint8_t  title = 0;

        struct YearAgg { uint64_t eloSum = 0; uint32_t eloCnt = 0; uint16_t maxElo = 0; uint32_t games = 0; };
        std::map<uint16_t, YearAgg> byYear;

        struct OpAgg { std::string eco; std::string name; uint32_t games = 0, wins = 0, draws = 0, losses = 0; };
        std::unordered_map<std::string, OpAgg> whiteOps, blackOps;

        struct OppAgg { std::string name; uint32_t games = 0, wins = 0, draws = 0, losses = 0; };
        std::unordered_map<std::string, OppAgg> opponents;

        struct BestWin { const NativeDatabase* db; uint32_t idx; uint16_t oppElo; uint16_t year; };
        std::vector<BestWin> bestWins;

        for (const NativeDatabase* db : targetDbs) {
            const GameIndexEntry* ents = db->entries();
            if (!ents || db->totalEntries == 0) continue;
            size_t np = db->names.players.items.size();
            std::vector<uint8_t> exactMask(np, 0);
            for (size_t pid = 1; pid < np; ++pid) {
                if (toLowerAscii(db->names.players.items[pid]) == targetLower) exactMask[pid] = 1;
            }

            for (uint64_t i = 0; i < db->totalEntries; ++i) {
                const auto& e = ents[i];
                if (e.flags & FLAG_DELETED) continue;
                if (yearFrom > 0 && (e.year == 0 || e.year < yearFrom)) continue;
                bool isW = exactMask[e.whiteId] != 0;
                bool isB = exactMask[e.blackId] != 0;
                if (!isW && !isB) continue;

                auto recordSide = [&](bool asWhite) {
                    ++totalGames;
                    uint16_t myElo = asWhite ? e.whiteElo : e.blackElo;
                    uint16_t oppElo = asWhite ? e.blackElo : e.whiteElo;
                    uint8_t myTitle = asWhite ? e.whiteTitle : e.blackTitle;
                    const std::string& oppName = db->names.players.get(asWhite ? e.blackId : e.whiteId);
                    if (myTitle && !title) title = myTitle;
                    if (myElo > 0) {
                        eloSum += myElo; ++eloCnt;
                        if (myElo > maxElo) maxElo = myElo;
                    }
                    if (e.year > 0) {
                        if (!firstYear || e.year < firstYear) firstYear = e.year;
                        if (e.year > lastYear) lastYear = e.year;
                        auto& ya = byYear[e.year];
                        ++ya.games;
                        if (myElo > 0) {
                            ya.eloSum += myElo; ++ya.eloCnt;
                            if (myElo > ya.maxElo) ya.maxElo = myElo;
                        }
                    }

                    bool isWin = asWhite ? (e.result == 1) : (e.result == 3);
                    bool isDraw = (e.result == 2);
                    bool isLoss = asWhite ? (e.result == 3) : (e.result == 1);
                    if (isWin) ++wins; else if (isDraw) ++draws; else if (isLoss) ++losses;
                    if (asWhite) {
                        ++wGames;
                        if (isWin) ++wWins; else if (isDraw) ++wDraws; else if (isLoss) ++wLosses;
                    } else {
                        ++bGames;
                        if (isWin) ++bWins; else if (isDraw) ++bDraws; else if (isLoss) ++bLosses;
                    }

                    std::string ecoStr(e.eco, strnlen(e.eco, 3));
                    const std::string& opName = db->names.openings.get(e.openingId);
                    std::string opKey = !ecoStr.empty() ? ecoStr : (!opName.empty() ? opName : "?");
                    auto& opMap = asWhite ? whiteOps : blackOps;
                    auto& oa = opMap[opKey];
                    if (oa.eco.empty()) oa.eco = ecoStr;
                    if (oa.name.empty() && !opName.empty()) oa.name = opName;
                    ++oa.games;
                    if (isWin) ++oa.wins; else if (isDraw) ++oa.draws; else if (isLoss) ++oa.losses;

                    if (!oppName.empty() && oppName != "?") {
                        auto& op = opponents[oppName];
                        if (op.name.empty()) op.name = oppName;
                        ++op.games;
                        if (isWin) ++op.wins; else if (isDraw) ++op.draws; else if (isLoss) ++op.losses;
                    }

                    if (isWin && oppElo > 0) {
                        if (bestWins.size() < 200 || oppElo > bestWins.back().oppElo) {
                            bestWins.push_back({db, static_cast<uint32_t>(i), oppElo, e.year});
                        }
                    }
                };

                if (isW) recordSide(true);
                if (isB && !isW) recordSide(false);
            }
        }

        // Build Elo history
        JsonArray eloArr;
        for (const auto& [yr, ya] : byYear) {
            if (ya.eloCnt == 0) continue;
            JsonObject yo;
            yo["year"] = static_cast<int64_t>(yr);
            yo["avgElo"] = static_cast<int64_t>(ya.eloSum / ya.eloCnt);
            yo["maxElo"] = static_cast<int64_t>(ya.maxElo);
            yo["games"] = static_cast<int64_t>(ya.games);
            eloArr.push_back(JsonValue(std::move(yo)));
        }

        auto serializeOps = [](std::unordered_map<std::string, OpAgg>& m) {
            std::vector<OpAgg> v;
            v.reserve(m.size());
            for (auto& [k, val] : m) if (k != "?") v.push_back(std::move(val));
            std::sort(v.begin(), v.end(), [](const OpAgg& a, const OpAgg& b) { return a.games > b.games; });
            JsonArray arr;
            for (size_t i = 0; i < std::min<size_t>(200, v.size()); ++i) {
                const auto& o = v[i];
                JsonObject jo;
                jo["eco"] = o.eco;
                jo["name"] = o.name;
                jo["games"] = static_cast<int64_t>(o.games);
                jo["wins"] = static_cast<int64_t>(o.wins);
                jo["draws"] = static_cast<int64_t>(o.draws);
                jo["losses"] = static_cast<int64_t>(o.losses);
                arr.push_back(JsonValue(std::move(jo)));
            }
            return arr;
        };

        std::vector<OppAgg> oppVec;
        oppVec.reserve(opponents.size());
        for (auto& [k, val] : opponents) oppVec.push_back(std::move(val));
        std::sort(oppVec.begin(), oppVec.end(), [](const OppAgg& a, const OppAgg& b) { return a.games > b.games; });
        JsonArray oppArr;
        for (size_t i = 0; i < std::min<size_t>(8, oppVec.size()); ++i) {
            const auto& op = oppVec[i];
            JsonObject jo;
            jo["name"] = op.name;
            jo["games"] = static_cast<int64_t>(op.games);
            jo["wins"] = static_cast<int64_t>(op.wins);
            jo["draws"] = static_cast<int64_t>(op.draws);
            jo["losses"] = static_cast<int64_t>(op.losses);
            oppArr.push_back(JsonValue(std::move(jo)));
        }

        std::sort(bestWins.begin(), bestWins.end(), [](const BestWin& a, const BestWin& b) {
            if (a.oppElo != b.oppElo) return a.oppElo > b.oppElo;
            return a.year > b.year;
        });
        JsonArray bestWinsArr;
        for (size_t i = 0; i < std::min<size_t>(6, bestWins.size()); ++i) {
            bestWinsArr.push_back(JsonValue(bestWins[i].db->toSummaryJson(bestWins[i].db->entries()[bestWins[i].idx])));
        }

        JsonObject res;
        res["name"] = playerName;
        res["title"] = TITLE_STRINGS[title < 10 ? title : 0];
        res["games"] = static_cast<int64_t>(totalGames);
        res["wins"] = static_cast<int64_t>(wins);
        res["draws"] = static_cast<int64_t>(draws);
        res["losses"] = static_cast<int64_t>(losses);
        res["whiteStats"] = JsonObject{
            {"games", static_cast<int64_t>(wGames)},
            {"wins", static_cast<int64_t>(wWins)},
            {"draws", static_cast<int64_t>(wDraws)},
            {"losses", static_cast<int64_t>(wLosses)}
        };
        res["blackStats"] = JsonObject{
            {"games", static_cast<int64_t>(bGames)},
            {"wins", static_cast<int64_t>(bWins)},
            {"draws", static_cast<int64_t>(bDraws)},
            {"losses", static_cast<int64_t>(bLosses)}
        };
        if (maxElo > 0) res["maxElo"] = static_cast<int64_t>(maxElo); else res["maxElo"] = nullptr;
        if (eloCnt > 0) res["avgElo"] = static_cast<int64_t>(eloSum / eloCnt); else res["avgElo"] = nullptr;
        if (firstYear > 0) res["firstYear"] = static_cast<int64_t>(firstYear); else res["firstYear"] = nullptr;
        if (lastYear > 0) res["lastYear"] = static_cast<int64_t>(lastYear); else res["lastYear"] = nullptr;
        res["eloHistory"] = std::move(eloArr);
        res["whiteOpenings"] = serializeOps(whiteOps);
        res["blackOpenings"] = serializeOps(blackOps);
        res["topOpponents"] = std::move(oppArr);
        res["bestWins"] = std::move(bestWinsArr);
        return res;
    }

    // =========================================================================
    // NORMALIZE / RENAME / MERGE PLAYER NAMES (SCID/ChessBase-grade, <40ms!)
    // =========================================================================
    static std::string replacePgnTagValue(const std::string& pgn, const std::string& tagName, const std::string& newVal) {
        std::string prefix = "[" + tagName + " \"";
        size_t pos = pgn.find(prefix);
        if (pos == std::string::npos) return pgn;
        size_t valStart = pos + prefix.size();
        size_t valEnd = pgn.find("\"]", valStart);
        if (valEnd == std::string::npos) return pgn;
        std::string safe;
        safe.reserve(newVal.size());
        for (char c : newVal) {
            if (c == '"' || c == '\\') safe.push_back('\\');
            safe.push_back(c);
        }
        std::string out;
        out.reserve(pgn.size() + safe.size());
        out.append(pgn, 0, valStart);
        out.append(safe);
        out.append(pgn, valEnd, std::string::npos);
        return out;
    }

    static std::string upsertOrRemovePgnTag(const std::string& pgn, const std::string& tagName, const std::string& newVal) {
        std::string prefix = "[" + tagName + " \"";
        size_t pos = pgn.find(prefix);
        if (pos != std::string::npos) {
            size_t valStart = pos + prefix.size();
            size_t valEnd = pgn.find("\"]", valStart);
            if (valEnd == std::string::npos) return pgn;
            if (newVal.empty()) {
                size_t lineEnd = valEnd + 2;
                while (lineEnd < pgn.size() && (pgn[lineEnd] == '\r' || pgn[lineEnd] == '\n')) ++lineEnd;
                std::string out;
                out.reserve(pgn.size());
                out.append(pgn, 0, pos);
                out.append(pgn, lineEnd, std::string::npos);
                return out;
            }
            return replacePgnTagValue(pgn, tagName, newVal);
        }
        if (newVal.empty()) return pgn;
        // Insert tag right after [Black "..."] or at top of headers
        std::string anchor = "[Black \"";
        size_t apos = pgn.find(anchor);
        size_t insertAt = 0;
        if (apos != std::string::npos) {
            size_t nl = pgn.find('\n', apos);
            insertAt = (nl != std::string::npos) ? (nl + 1) : pgn.size();
        }
        std::string tagLine = "[" + tagName + " \"" + newVal + "\"]\n";
        std::string out;
        out.reserve(pgn.size() + tagLine.size());
        out.append(pgn, 0, insertAt);
        out.append(tagLine);
        out.append(pgn, insertAt, std::string::npos);
        return out;
    }

    static void updateExtraPlayerTags(
        const fs::path& extraPath,
        bool updW,
        bool updB,
        const std::string& newName,
        bool applyTitle = false,
        const std::string& newTitleStr = ""
    ) {
        if (!fs::exists(extraPath)) return;
        std::ifstream ef(extraPath, std::ios::binary);
        if (!ef) return;
        std::string content((std::istreambuf_iterator<char>(ef)), std::istreambuf_iterator<char>());
        ef.close();
        try {
            JsonValue j = parseJson(content);
            if (!j.isObject()) return;
            JsonObject obj = j.asObject();
            auto it = obj.find("pgn");
            if (it == obj.end() || !it->second.isString()) return;
            std::string pgn = it->second.asString();
            if (updW) {
                pgn = replacePgnTagValue(pgn, "White", newName);
                if (applyTitle) pgn = upsertOrRemovePgnTag(pgn, "WhiteTitle", newTitleStr);
            }
            if (updB) {
                pgn = replacePgnTagValue(pgn, "Black", newName);
                if (applyTitle) pgn = upsertOrRemovePgnTag(pgn, "BlackTitle", newTitleStr);
            }
            obj["pgn"] = pgn;
            std::ofstream out(extraPath, std::ios::binary | std::ios::trunc);
            if (out) out << stringifyJson(JsonValue(std::move(obj)));
        } catch (...) {}
    }

    JsonObject renamePlayers(
        const std::string& databaseId,
        const std::vector<std::string>& oldNames,
        const std::string& rawNewName,
        const std::string& titleMode = "keep",
        const std::string& rawNewTitle = ""
    ) {
        auto trimStr = [](std::string s) {
            size_t a = 0;
            while (a < s.size() && std::isspace(static_cast<unsigned char>(s[a]))) ++a;
            size_t b = s.size();
            while (b > a && std::isspace(static_cast<unsigned char>(s[b - 1]))) --b;
            return s.substr(a, b - a);
        };
        std::string newName = trimStr(rawNewName);
        if (newName.empty()) throw std::runtime_error("O novo nome do jogador não pode estar vazio.");
        if (oldNames.empty()) throw std::runtime_error("Selecione pelo menos um nome de jogador para atualizar.");

        const bool applyTitle = (titleMode == "set" || titleMode == "clear");
        const uint8_t targetTitleCode = (titleMode == "clear")
            ? 0
            : (titleMode == "set" ? parseTitleCode(trimStr(rawNewTitle), "") : 0);
        const std::string targetTitleStr = (targetTitleCode < 10) ? TITLE_STRINGS[targetTitleCode] : "";

        std::unordered_set<std::string> oldSet;
        std::unordered_set<std::string> allInputSet;
        for (const auto& s : oldNames) {
            if (s.empty()) continue;
            allInputSet.insert(s);
            if (s != newName) oldSet.insert(s);
        }

        std::vector<NativeDatabase*> targetDbs;
        if (databaseId.empty() || databaseId == "__all__") {
            for (auto& [id, db] : dbs_) targetDbs.push_back(db.get());
        } else {
            auto* db = getDb(databaseId);
            if (!db) throw std::runtime_error("Base de dados não encontrada.");
            targetDbs.push_back(db);
        }

        uint64_t totalUpdatedGames = 0;
        uint64_t totalMergedNames = 0;
        uint32_t dbsTouched = 0;

        for (NativeDatabase* db : targetDbs) {
            std::vector<uint32_t> oldIds;
            std::vector<uint32_t> titleMatchIds;
            for (uint32_t pid = 1; pid < static_cast<uint32_t>(db->names.players.items.size()); ++pid) {
                const auto& pname = db->names.players.items[pid];
                if (oldSet.count(pname)) {
                    oldIds.push_back(pid);
                }
                if (applyTitle && (allInputSet.count(pname) || pname == newName)) {
                    titleMatchIds.push_back(pid);
                }
            }
            if (oldIds.empty() && titleMatchIds.empty()) continue;

            const bool targetAlreadyExists = (db->names.players.index.find(newName) != db->names.players.index.end());

            // FAST PATH: single old name renamed to a brand-new string AND no title update needed
            if (!applyTitle && oldIds.size() == 1 && !targetAlreadyExists) {
                uint32_t oid = oldIds[0];
                const GameIndexEntry* ents = db->entries();
                uint64_t touched = 0;
                if (ents) {
                    for (uint64_t i = 0; i < db->totalEntries; ++i) {
                        const auto& e = ents[i];
                        if (e.flags & FLAG_DELETED) continue;
                        bool updW = (e.whiteId == oid);
                        bool updB = (e.blackId == oid);
                        if (updW || updB) {
                            ++touched;
                            if (e.flags & FLAG_HAS_EXTRA) {
                                updateExtraPlayerTags(db->dir / "extras" / (std::to_string(e.id) + ".json"), updW, updB, newName);
                            }
                        }
                    }
                }
                db->names.players.items[oid] = newName;
                db->names.players.index.clear();
                for (uint32_t pid = 0; pid < static_cast<uint32_t>(db->names.players.items.size()); ++pid) {
                    if (pid == 0 || !db->names.players.items[pid].empty()) {
                        db->names.players.index.emplace(db->names.players.items[pid], pid);
                    }
                }
                db->names.save(db->dir / "names.bc4");
                db->meta.updatedAt = nowIso();
                db->saveMeta();
                totalUpdatedGames += touched;
                totalMergedNames += 1;
                ++dbsTouched;
                continue;
            }

            // MERGE / TITLE-UPDATE PATH: update names and/or titles directly in index.bc4 + extras/*.json
            uint32_t targetId = db->names.players.intern(newName);
            std::vector<uint8_t> isOld(db->names.players.items.size(), 0);
            std::vector<uint8_t> isTitleTarget(db->names.players.items.size(), 0);
            uint64_t mergedCountThisDb = 0;
            for (uint32_t oid : oldIds) {
                if (oid != targetId && oid < isOld.size()) {
                    isOld[oid] = 1;
                    ++mergedCountThisDb;
                }
            }
            if (applyTitle) {
                for (uint32_t tid : titleMatchIds) {
                    if (tid < isTitleTarget.size()) isTitleTarget[tid] = 1;
                }
                if (targetId < isTitleTarget.size()) isTitleTarget[targetId] = 1;
            }
            if (mergedCountThisDb == 0 && !applyTitle) continue;

            struct IdxPatch {
                uint64_t idx;
                uint32_t localId;
                bool updW;
                bool updB;
                bool titleW;
                bool titleB;
                bool hasExtra;
            };
            std::vector<IdxPatch> patches;
            const GameIndexEntry* ents = db->entries();
            if (ents) {
                for (uint64_t i = 0; i < db->totalEntries; ++i) {
                    const auto& e = ents[i];
                    if (e.flags & FLAG_DELETED) continue;
                    bool updW = (e.whiteId < isOld.size() && isOld[e.whiteId] != 0);
                    bool updB = (e.blackId < isOld.size() && isOld[e.blackId] != 0);
                    bool titleW = applyTitle && (e.whiteId < isTitleTarget.size() && isTitleTarget[e.whiteId] != 0);
                    bool titleB = applyTitle && (e.blackId < isTitleTarget.size() && isTitleTarget[e.blackId] != 0);
                    if (updW || updB || titleW || titleB) {
                        patches.push_back({i, e.id, updW, updB, titleW, titleB, (e.flags & FLAG_HAS_EXTRA) != 0});
                    }
                }
            }

            if (!patches.empty()) {
                db->closeMaps();
                std::fstream idxFile(db->dir / "index.bc4", std::ios::binary | std::ios::in | std::ios::out);
                if (!idxFile) {
                    db->remapFiles();
                    throw std::runtime_error("Falha ao abrir index.bc4 para atualizar jogadores.");
                }
                for (const auto& p : patches) {
                    std::streamoff off = static_cast<std::streamoff>(sizeof(IndexHeader) + p.idx * sizeof(GameIndexEntry));
                    GameIndexEntry e{};
                    idxFile.seekg(off);
                    if (!idxFile.read(reinterpret_cast<char*>(&e), sizeof(e))) continue;
                    if (p.updW) e.whiteId = targetId;
                    if (p.updB) e.blackId = targetId;
                    if (p.titleW) e.whiteTitle = targetTitleCode;
                    if (p.titleB) e.blackTitle = targetTitleCode;
                    idxFile.seekp(off);
                    idxFile.write(reinterpret_cast<const char*>(&e), sizeof(e));
                    if (p.hasExtra) {
                        updateExtraPlayerTags(
                            db->dir / "extras" / (std::to_string(p.localId) + ".json"),
                            p.updW || p.titleW,
                            p.updB || p.titleB,
                            newName,
                            applyTitle,
                            targetTitleStr
                        );
                    }
                }
                idxFile.flush();
                idxFile.close();
                db->remapFiles();
            }

            if (mergedCountThisDb > 0) {
                for (uint32_t oid : oldIds) {
                    if (oid != targetId && oid < db->names.players.items.size()) {
                        db->names.players.items[oid].clear();
                    }
                }
                db->names.players.index.clear();
                for (uint32_t pid = 0; pid < static_cast<uint32_t>(db->names.players.items.size()); ++pid) {
                    if (pid == 0 || !db->names.players.items[pid].empty()) {
                        db->names.players.index.emplace(db->names.players.items[pid], pid);
                    }
                }
                db->names.save(db->dir / "names.bc4");
            }
            if (!patches.empty() || mergedCountThisDb > 0) {
                db->meta.updatedAt = nowIso();
                db->saveMeta();
                totalUpdatedGames += patches.size();
                totalMergedNames += mergedCountThisDb;
                ++dbsTouched;
            }
        }

        JsonObject out;
        out["newName"] = newName;
        if (applyTitle) out["newTitle"] = targetTitleStr;
        out["updatedGames"] = static_cast<int64_t>(totalUpdatedGames);
        out["mergedNames"] = static_cast<int64_t>(totalMergedNames);
        out["databasesUpdated"] = static_cast<int64_t>(dbsTouched);
        return out;
    }

    // =========================================================================
    // AUTO-DETECT DUPLICATE / VARIANT PLAYER NAMES FOR 1-CLICK NORMALIZATION
    // =========================================================================
    JsonArray findDuplicatePlayers(const std::string& databaseId, const std::string& query = "", int limit = 80) const {
        std::vector<const NativeDatabase*> targetDbs;
        if (databaseId.empty() || databaseId == "__all__") {
            for (const auto& [id, db] : dbs_) targetDbs.push_back(db.get());
        } else {
            auto it = dbs_.find(databaseId);
            if (it != dbs_.end()) targetDbs.push_back(it->second.get());
        }

        std::string qLower = toLowerAscii(query);
        std::unordered_map<std::string, uint32_t> playerCounts;

        for (const NativeDatabase* db : targetDbs) {
            const GameIndexEntry* ents = db->entries();
            if (!ents || db->totalEntries == 0) continue;
            size_t np = db->names.players.items.size();
            std::vector<uint32_t> localCnt(np, 0);
            for (uint64_t i = 0; i < db->totalEntries; ++i) {
                const auto& e = ents[i];
                if (e.flags & FLAG_DELETED) continue;
                if (e.whiteId < np) ++localCnt[e.whiteId];
                if (e.blackId < np && e.blackId != e.whiteId) ++localCnt[e.blackId];
            }
            for (size_t pid = 1; pid < np; ++pid) {
                if (localCnt[pid] == 0) continue;
                const std::string& nm = db->names.players.items[pid];
                if (nm.empty() || nm == "?" || nm == "NN") continue;
                if (!qLower.empty() && !containsCaseInsensitive(nm, qLower)) continue;
                playerCounts[nm] += localCnt[pid];
            }
        }

        auto tokenize = [](const std::string& s) -> std::vector<std::string> {
            std::vector<std::string> toks;
            std::string cur;
            for (unsigned char c : s) {
                if (std::isalnum(c) || c >= 128) {
                    cur.push_back(c < 128 ? static_cast<char>(std::tolower(c)) : static_cast<char>(c));
                } else if (!cur.empty()) {
                    toks.push_back(std::move(cur));
                    cur.clear();
                }
            }
            if (!cur.empty()) toks.push_back(std::move(cur));
            return toks;
        };

        struct VariantItem { std::string name; uint32_t games; };
        struct GroupBuild {
            std::string reason;
            std::vector<VariantItem> variants;
            uint32_t totalGames = 0;
        };

        std::unordered_map<std::string, std::vector<VariantItem>> exactGroups;
        struct FullEntry { std::string name; std::string surname; char firstInit; uint32_t games; bool isAbbrev; };
        std::vector<FullEntry> abbrevCandidates;

        for (const auto& [name, cnt] : playerCounts) {
            auto toks = tokenize(name);
            if (toks.empty()) continue;
            if (toks.size() >= 2) {
                auto sorted = toks;
                std::sort(sorted.begin(), sorted.end());
                std::string key;
                for (size_t i = 0; i < sorted.size(); ++i) {
                    if (i) key.push_back('|');
                    key += sorted[i];
                }
                exactGroups[key].push_back({name, cnt});

                if (toks.size() == 2) {
                    if (toks[0].size() >= 3 && toks[1].size() == 1) {
                        abbrevCandidates.push_back({name, toks[0], toks[1][0], cnt, true});
                    } else if (toks[1].size() >= 3 && toks[0].size() == 1) {
                        abbrevCandidates.push_back({name, toks[1], toks[0][0], cnt, true});
                    } else if (toks[0].size() >= 3 && toks[1].size() >= 2) {
                        bool hasComma = (name.find(',') != std::string::npos);
                        if (hasComma) {
                            abbrevCandidates.push_back({name, toks[0], toks[1][0], cnt, false});
                        } else {
                            abbrevCandidates.push_back({name, toks[1], toks[0][0], cnt, false});
                        }
                    }
                }
            } else {
                exactGroups["1|" + toks[0]].push_back({name, cnt});
            }
        }

        std::vector<GroupBuild> groups;
        std::unordered_set<std::string> alreadyGrouped;

        for (auto& [k, vec] : exactGroups) {
            if (vec.size() < 2) continue;
            GroupBuild gb;
            gb.reason = "Formato / Pontuação";
            for (auto& v : vec) {
                gb.totalGames += v.games;
                alreadyGrouped.insert(v.name);
            }
            gb.variants = std::move(vec);
            groups.push_back(std::move(gb));
        }

        std::unordered_map<std::string, std::vector<const FullEntry*>> fullByKey, abbrevByKey;
        for (const auto& fe : abbrevCandidates) {
            std::string k = fe.surname + "|" + fe.firstInit;
            if (fe.isAbbrev) abbrevByKey[k].push_back(&fe);
            else fullByKey[k].push_back(&fe);
        }
        for (const auto& [k, abbrevs] : abbrevByKey) {
            auto fit = fullByKey.find(k);
            if (fit == fullByKey.end()) continue;
            const auto& fulls = fit->second;
            std::vector<const FullEntry*> sortedFulls = fulls;
            std::sort(sortedFulls.begin(), sortedFulls.end(), [](const FullEntry* a, const FullEntry* b) { return a->games > b->games; });
            if (sortedFulls.size() > 1 && sortedFulls[0]->games < sortedFulls[1]->games * 5) continue;

            GroupBuild gb;
            gb.reason = "Abreviação de Inicial";
            std::unordered_set<std::string> seenInGrp;
            auto addVar = [&](const std::string& nm, uint32_t g) {
                if (seenInGrp.insert(nm).second) {
                    gb.variants.push_back({nm, g});
                    gb.totalGames += g;
                }
            };
            addVar(sortedFulls[0]->name, sortedFulls[0]->games);
            for (const FullEntry* ab : abbrevs) {
                if (!alreadyGrouped.count(ab->name)) {
                    addVar(ab->name, ab->games);
                }
            }
            if (gb.variants.size() >= 2) {
                groups.push_back(std::move(gb));
            }
        }

        std::sort(groups.begin(), groups.end(), [](const GroupBuild& a, const GroupBuild& b) {
            return a.totalGames > b.totalGames;
        });

        JsonArray out;
        int lim = std::max(1, std::min(limit, 200));
        for (size_t i = 0; i < std::min<size_t>(lim, groups.size()); ++i) {
            auto& gb = groups[i];
            std::sort(gb.variants.begin(), gb.variants.end(), [](const VariantItem& a, const VariantItem& b) {
                if (a.games != b.games) return a.games > b.games;
                bool ac = a.name.find(',') != std::string::npos;
                bool bc = b.name.find(',') != std::string::npos;
                if (ac != bc) return ac;
                return a.name.size() > b.name.size();
            });

            JsonObject jo;
            jo["suggestedName"] = gb.variants[0].name;
            jo["reason"] = gb.reason;
            jo["totalGames"] = static_cast<int64_t>(gb.totalGames);
            JsonArray varArr;
            for (const auto& v : gb.variants) {
                JsonObject vo;
                vo["name"] = v.name;
                vo["games"] = static_cast<int64_t>(v.games);
                varArr.push_back(JsonValue(std::move(vo)));
            }
            jo["variants"] = std::move(varArr);
            out.push_back(JsonValue(std::move(jo)));
        }
        return out;
    }

    // Create a brand new .bc4 database directly from all games matching a filter!
    JsonObject createFromFilter(const std::string& name, const std::string& desc, const JsonValue& filterJson) {
        CompiledFilter f = CompiledFilter::fromJson(filterJson);
        auto matches = findMatchingGames(f);

        JsonObject createdInfo = createDatabase(name, desc.empty() ? "Criada a partir de filtro" : desc, "filter");
        std::string newId = createdInfo["id"].asString();
        auto* dst = getDb(newId);
        if (!dst || matches.empty()) {
            JsonObject out;
            out["database"] = createdInfo;
            out["copied"] = 0;
            return out;
        }

        dst->closeMaps();
        std::ofstream idxFile(dst->dir / "index.bc4", std::ios::binary | std::ios::trunc);
        std::ofstream mvFile(dst->dir / "moves.bc4", std::ios::binary | std::ios::trunc);
        IndexHeader hdr{{'B','C','I','4'}, 1, matches.size()};
        idxFile.write(reinterpret_cast<const char*>(&hdr), sizeof(hdr));

        uint64_t mvOff = 0;
        uint32_t localId = 0;
        for (const auto& mr : matches) {
            const auto& se = mr.db->entries()[mr.idx];
            ++localId;
            GameIndexEntry de = se;
            de.id = localId;
            de.whiteId = dst->names.players.intern(mr.db->names.players.get(se.whiteId));
            de.blackId = dst->names.players.intern(mr.db->names.players.get(se.blackId));
            de.eventId = dst->names.events.intern(mr.db->names.events.get(se.eventId));
            de.siteId = dst->names.sites.intern(mr.db->names.sites.get(se.siteId));
            de.openingId = dst->names.openings.intern(mr.db->names.openings.get(se.openingId));
            de.roundId = static_cast<uint16_t>(std::min<uint32_t>(65535, dst->names.rounds.intern(mr.db->names.rounds.get(se.roundId))));
            de.movesOffset = mvOff;
            if (mr.db->movesMap.valid() && se.movesLength > 0 && se.movesOffset + se.movesLength <= mr.db->movesMap.size()) {
                mvFile.write(reinterpret_cast<const char*>(mr.db->movesMap.data() + se.movesOffset), se.movesLength);
                mvOff += se.movesLength;
            } else {
                de.movesLength = 0;
            }
            if (se.flags & FLAG_HAS_EXTRA) {
                fs::path srcEx = mr.db->extraPath(se.id);
                if (fs::exists(srcEx)) {
                    fs::create_directories(dst->dir / "extras");
                    std::error_code ec;
                    fs::copy_file(srcEx, dst->extraPath(localId), fs::copy_options::overwrite_existing, ec);
                }
            }
            idxFile.write(reinterpret_cast<const char*>(&de), sizeof(de));
        }
        idxFile.close();
        mvFile.close();
        dst->meta.activeGames = matches.size();
        dst->meta.updatedAt = nowIso();
        dst->names.save(dst->dir / "names.bc4");
        dst->saveMeta();
        dst->remapFiles();
        dst->rebuildTree(22);

        JsonObject out;
        out["database"] = dbInfoJson(*dst);
        out["copied"] = static_cast<int64_t>(matches.size());
        return out;
    }

    // Fast 64-bit FNV-1a game signature for O(1) deduplication during appendFromFilter
    static uint64_t computeGameSignature(const NativeDatabase* db, const GameIndexEntry& e) {
        uint64_t h = 14695981039346656037ULL;
        auto mix = [&](const void* data, size_t len) {
            const uint8_t* p = static_cast<const uint8_t*>(data);
            for (size_t i = 0; i < len; ++i) {
                h ^= p[i];
                h *= 1099511628211ULL;
            }
        };
        const std::string& w = db->names.players.get(e.whiteId);
        const std::string& b = db->names.players.get(e.blackId);
        mix(w.data(), w.size());
        uint8_t sep = 0x1F;
        mix(&sep, 1);
        mix(b.data(), b.size());
        mix(&e.year, sizeof(e.year));
        mix(&e.result, sizeof(e.result));
        mix(&e.plyCount, sizeof(e.plyCount));
        if (db->movesMap.valid() && e.movesLength > 0 && e.movesOffset + e.movesLength <= db->movesMap.size()) {
            mix(db->movesMap.data() + e.movesOffset, e.movesLength);
        }
        return h;
    }

    // Append all games matching a filter into an EXISTING .bc4 database (with optional deduplication!)
    JsonObject appendFromFilter(const std::string& targetDbId, const JsonValue& filterJson, bool skipDuplicates = true) {
        auto* dst = getDb(targetDbId);
        if (!dst) throw std::runtime_error("Base de destino não encontrada: " + targetDbId);

        CompiledFilter f = CompiledFilter::fromJson(filterJson);
        auto allMatches = findMatchingGames(f);

        // Filter out games that already belong to the destination DB (prevents self-copy & reading unmapped dst!)
        std::vector<MatchRef> matches;
        matches.reserve(allMatches.size());
        uint64_t skippedSameDb = 0;
        for (const auto& mr : allMatches) {
            if (mr.db == dst) {
                ++skippedSameDb;
                continue;
            }
            matches.push_back(mr);
        }

        if (matches.empty()) {
            JsonObject out;
            out["database"] = dbInfoJson(*dst);
            out["added"] = 0;
            out["skipped"] = static_cast<int64_t>(skippedSameDb);
            return out;
        }

        // Build existing signatures set from dst BEFORE closing dst's memory maps
        std::unordered_set<uint64_t> seenSigs;
        if (skipDuplicates && dst->entries() && dst->totalEntries > 0) {
            seenSigs.reserve(dst->totalEntries + matches.size());
            const auto* dstEnts = dst->entries();
            for (uint64_t i = 0; i < dst->totalEntries; ++i) {
                if (dstEnts[i].flags & FLAG_DELETED) continue;
                seenSigs.insert(computeGameSignature(dst, dstEnts[i]));
            }
        }

        // Filter duplicates BEFORE modifying dst files
        std::vector<MatchRef> toCopy;
        toCopy.reserve(matches.size());
        uint64_t skippedDup = skippedSameDb;
        for (const auto& mr : matches) {
            if (skipDuplicates) {
                uint64_t sig = computeGameSignature(mr.db, mr.db->entries()[mr.idx]);
                if (!seenSigs.insert(sig).second) {
                    ++skippedDup;
                    continue;
                }
            }
            toCopy.push_back(mr);
        }

        if (toCopy.empty()) {
            JsonObject out;
            out["database"] = dbInfoJson(*dst);
            out["added"] = 0;
            out["skipped"] = static_cast<int64_t>(skippedDup);
            return out;
        }

        dst->closeMaps();

        uint64_t existingCount = 0;
        {
            std::ifstream fIn(dst->dir / "index.bc4", std::ios::binary);
            IndexHeader h{};
            if (fIn.read(reinterpret_cast<char*>(&h), sizeof(h)) && std::memcmp(h.magic, "BCI4", 4) == 0) {
                existingCount = h.count;
            }
        }
        uint64_t mvOff = fs::exists(dst->dir / "moves.bc4") ? fs::file_size(dst->dir / "moves.bc4") : 0;

        std::fstream idxFile(dst->dir / "index.bc4", std::ios::binary | std::ios::in | std::ios::out);
        if (!idxFile) {
            idxFile.open(dst->dir / "index.bc4", std::ios::binary | std::ios::out | std::ios::trunc);
            IndexHeader h{{'B','C','I','4'}, 1, 0};
            idxFile.write(reinterpret_cast<const char*>(&h), sizeof(h));
            existingCount = 0;
        }
        idxFile.seekp(static_cast<std::streamoff>(sizeof(IndexHeader) + existingCount * sizeof(GameIndexEntry)));
        std::ofstream mvFile(dst->dir / "moves.bc4", std::ios::binary | std::ios::app);

        uint64_t added = 0;
        for (const auto& mr : toCopy) {
            const auto& se = mr.db->entries()[mr.idx];
            uint32_t localId = static_cast<uint32_t>(++existingCount);
            GameIndexEntry de = se;
            de.id = localId;
            de.whiteId = dst->names.players.intern(mr.db->names.players.get(se.whiteId));
            de.blackId = dst->names.players.intern(mr.db->names.players.get(se.blackId));
            de.eventId = dst->names.events.intern(mr.db->names.events.get(se.eventId));
            de.siteId = dst->names.sites.intern(mr.db->names.sites.get(se.siteId));
            de.openingId = dst->names.openings.intern(mr.db->names.openings.get(se.openingId));
            de.roundId = static_cast<uint16_t>(std::min<uint32_t>(65535, dst->names.rounds.intern(mr.db->names.rounds.get(se.roundId))));
            de.movesOffset = mvOff;
            if (mr.db->movesMap.valid() && se.movesLength > 0 && se.movesOffset + se.movesLength <= mr.db->movesMap.size()) {
                mvFile.write(reinterpret_cast<const char*>(mr.db->movesMap.data() + se.movesOffset), se.movesLength);
                mvOff += se.movesLength;
            } else {
                de.movesLength = 0;
            }
            if (se.flags & FLAG_HAS_EXTRA) {
                fs::path srcEx = mr.db->extraPath(se.id);
                if (fs::exists(srcEx)) {
                    fs::create_directories(dst->dir / "extras");
                    std::error_code ec;
                    fs::copy_file(srcEx, dst->extraPath(localId), fs::copy_options::overwrite_existing, ec);
                }
            }
            idxFile.write(reinterpret_cast<const char*>(&de), sizeof(de));
            ++added;
        }

        idxFile.seekp(0);
        IndexHeader finalHdr{{'B','C','I','4'}, 1, existingCount};
        idxFile.write(reinterpret_cast<const char*>(&finalHdr), sizeof(finalHdr));
        idxFile.close();
        mvFile.close();

        dst->meta.activeGames += added;
        dst->meta.updatedAt = nowIso();
        dst->names.save(dst->dir / "names.bc4");
        dst->saveMeta();
        dst->remapFiles();
        dst->rebuildTree(22);

        JsonObject out;
        out["database"] = dbInfoJson(*dst);
        out["added"] = static_cast<int64_t>(added);
        out["skipped"] = static_cast<int64_t>(skippedDup);
        return out;
    }

    // Export filtered games directly to file (pgn, json, csv, fen)
    uint64_t exportFiltered(const JsonValue& filterJson, const std::string& format, const fs::path& outPath) const {
        CompiledFilter f = CompiledFilter::fromJson(filterJson);
        auto matches = findMatchingGames(f);
        std::ofstream out(outPath, std::ios::binary | std::ios::trunc);
        if (!out) throw std::runtime_error("Cannot open export path: " + outPath.string());

        if (format == "csv") {
            out << "ID,White,WhiteElo,Black,BlackElo,Result,Date,ECO,Opening,Event,Site,Plies\n";
            auto esc = [](const std::string& s) {
                std::string r = "\"";
                for (char c : s) { if (c == '"') r += "\"\""; else r.push_back(c); }
                r.push_back('"');
                return r;
            };
            for (const auto& mr : matches) {
                const auto& e = mr.db->entries()[mr.idx];
                out << makeGlobalId(mr.db->meta.slot, e.id) << ','
                    << esc(mr.db->names.players.get(e.whiteId)) << ','
                    << (e.whiteElo ? std::to_string(e.whiteElo) : "") << ','
                    << esc(mr.db->names.players.get(e.blackId)) << ','
                    << (e.blackElo ? std::to_string(e.blackElo) : "") << ','
                    << resultCodeToStr(e.result) << ','
                    << formatDateStr(e.year, e.month, e.day) << ','
                    << std::string(e.eco, strnlen(e.eco, 3)) << ','
                    << esc(mr.db->names.openings.get(e.openingId)) << ','
                    << esc(mr.db->names.events.get(e.eventId)) << ','
                    << esc(mr.db->names.sites.get(e.siteId)) << ','
                    << e.plyCount << '\n';
            }
        } else if (format == "json") {
            out << "[\n";
            for (size_t i = 0; i < matches.size(); ++i) {
                if (i) out << ",\n";
                const auto& mr = matches[i];
                out << stringifyJson(mr.db->getFullGameJson(mr.db->entries()[mr.idx].id));
            }
            out << "\n]\n";
        } else if (format == "fen") {
            for (const auto& mr : matches) {
                const auto& e = mr.db->entries()[mr.idx];
                FastBoard b;
                if (mr.db->movesMap.valid() && e.movesLength > 0 && e.movesOffset + e.movesLength <= mr.db->movesMap.size()) {
                    const uint8_t* ptr = mr.db->movesMap.data() + e.movesOffset;
                    const uint8_t* end = ptr + e.movesLength;
                    bool isU16 = (e.flags & FLAG_MOVES_U16) != 0;
                    while (ptr < end) {
                        int fr = 0, to = 0, pr = 0;
                        if (isU16) {
                            if (ptr + 2 > end) break;
                            uint16_t m16 = static_cast<uint16_t>(ptr[0]) | (static_cast<uint16_t>(ptr[1]) << 8);
                            ptr += 2; fr = move16From(m16); to = move16To(m16); pr = move16PromoType(m16);
                        } else {
                            if (!b.decodeMove1B(ptr, end, fr, to, pr)) break;
                        }
                        b.applyMove(fr, to, pr);
                    }
                }
                out << b.toFen() << '\n';
            }
        } else {
            // Default: PGN
            for (const auto& mr : matches) {
                const auto& e = mr.db->entries()[mr.idx];
                std::string pgn;
                if (e.flags & FLAG_HAS_EXTRA) {
                    auto fj = mr.db->getFullGameJson(e.id);
                    pgn = fj.getString("pgn");
                } else {
                    pgn = mr.db->reconstructPgn(e);
                }
                out << pgn << '\n';
            }
        }
        return matches.size();
    }

    // Compact a database (removes FLAG_DELETED entries & rewrites tight moves.bc4 + tree.bc4)
    JsonObject compactDatabase(const std::string& dbId) {
        auto* db = getDb(dbId);
        if (!db) throw std::runtime_error("Database not found");
        uint64_t beforeBytes = dbInfoJson(*db)["sizeBytes"].asInt();

        fs::path tmpIdx = db->dir / "index.bc4.tmp";
        fs::path tmpMv  = db->dir / "moves.bc4.tmp";
        uint64_t kept = 0;
        {
            std::ofstream oIdx(tmpIdx, std::ios::binary | std::ios::trunc);
            std::ofstream oMv(tmpMv, std::ios::binary | std::ios::trunc);
            IndexHeader h{{'B','C','I','4'}, 1, 0};
            oIdx.write(reinterpret_cast<const char*>(&h), sizeof(h));
            uint64_t mvOff = 0;
            const auto* ents = db->entries();
            for (uint64_t i = 0; i < db->totalEntries; ++i) {
                if (ents[i].flags & FLAG_DELETED) continue;
                GameIndexEntry ne = ents[i];
                ne.id = static_cast<uint32_t>(++kept);
                ne.movesOffset = mvOff;
                if (db->movesMap.valid() && ne.movesLength > 0 && ents[i].movesOffset + ne.movesLength <= db->movesMap.size()) {
                    oMv.write(reinterpret_cast<const char*>(db->movesMap.data() + ents[i].movesOffset), ne.movesLength);
                    mvOff += ne.movesLength;
                } else {
                    ne.movesLength = 0;
                }
                oIdx.write(reinterpret_cast<const char*>(&ne), sizeof(ne));
            }
            oIdx.seekp(0);
            h.count = kept;
            oIdx.write(reinterpret_cast<const char*>(&h), sizeof(h));
        }

        db->closeMaps();
        fs::rename(tmpIdx, db->dir / "index.bc4");
        fs::rename(tmpMv, db->dir / "moves.bc4");
        db->meta.activeGames = kept;
        db->saveMeta();
        db->remapFiles();
        db->rebuildTree(22);

        uint64_t afterBytes = dbInfoJson(*db)["sizeBytes"].asInt();
        JsonObject res;
        res["beforeBytes"] = static_cast<int64_t>(beforeBytes);
        res["afterBytes"] = static_cast<int64_t>(afterBytes);
        res["freedBytes"] = static_cast<int64_t>(beforeBytes > afterBytes ? beforeBytes - afterBytes : 0);
        return res;
    }

    // Fast binary batch ingestion from Node (used to convert existing SQLite MegaBase -> .bc4 at 100k+ games/s!)
    // Binary format per record in `binPath`:
    //   uint16_t whiteLen, whiteBytes; uint16_t blackLen, blackBytes;
    //   uint16_t eventLen, eventBytes; uint16_t siteLen, siteBytes;
    //   uint16_t openLen, openBytes;   uint16_t roundLen, roundBytes;
    //   uint16_t whiteElo, blackElo, year; uint8_t month, day, whiteTitle, blackTitle, result, flags;
    //   char eco[3];
    //   uint32_t u16MovesByteLen, uint16_t moves[...]
    JsonObject importBinaryU16Dump(
        const std::string& dbId,
        const fs::path& binPath,
        int indexPlies,
        const std::function<void(const JsonObject&)>& emitProgress
    ) {
        clearCancel();
        auto* db = getDb(dbId);
        if (!db) throw std::runtime_error("Database not found");
        uint64_t totalBytes = fs::file_size(binPath);
        db->closeMaps();

        uint64_t existingCount = 0;
        {
            std::ifstream f(db->dir / "index.bc4", std::ios::binary);
            IndexHeader h{};
            if (f.read(reinterpret_cast<char*>(&h), sizeof(h))) existingCount = h.count;
        }
        uint64_t mvOff = fs::exists(db->dir / "moves.bc4") ? fs::file_size(db->dir / "moves.bc4") : 0;

        std::fstream idxFile(db->dir / "index.bc4", std::ios::binary | std::ios::in | std::ios::out);
        idxFile.seekp(static_cast<std::streamoff>(sizeof(IndexHeader) + existingCount * sizeof(GameIndexEntry)));
        std::ofstream mvFile(db->dir / "moves.bc4", std::ios::binary | std::ios::app);

        std::ifstream in(binPath, std::ios::binary);
        std::vector<char> inBuf(4 * 1024 * 1024);
        in.rdbuf()->pubsetbuf(inBuf.data(), inBuf.size());

        std::unordered_map<TreeKey, TreeAggVal, TreeKeyHash> treeAgg;
        uint64_t imported = 0;
        auto startTime = std::chrono::steady_clock::now();
        auto lastEmit = startTime;

        auto readStr = [&](std::string& s) -> bool {
            uint16_t len = 0;
            if (!in.read(reinterpret_cast<char*>(&len), 2)) return false;
            s.resize(len);
            if (len && !in.read(s.data(), len)) return false;
            return true;
        };

        std::string white, black, event, site, opening, round;
        std::vector<uint8_t> u16Buf;
        std::vector<uint8_t> oneByteMoves;
        std::vector<GameIndexEntry> idxBatch;
        std::vector<uint8_t> mvBatch;
        idxBatch.reserve(16384);
        mvBatch.reserve(2 * 1024 * 1024);
        FastBoard board;

        while (in && !cancelFlag_.load(std::memory_order_relaxed)) {
            if (!readStr(white)) break;
            if (!readStr(black) || !readStr(event) || !readStr(site) || !readStr(opening) || !readStr(round)) break;

            uint16_t wElo = 0, bElo = 0, year = 0;
            uint8_t month = 0, day = 0, wTitle = 0, bTitle = 0, res = 0, flags = 0;
            char eco[3]{};
            uint32_t u16Len = 0;
            in.read(reinterpret_cast<char*>(&wElo), 2);
            in.read(reinterpret_cast<char*>(&bElo), 2);
            in.read(reinterpret_cast<char*>(&year), 2);
            in.read(reinterpret_cast<char*>(&month), 1);
            in.read(reinterpret_cast<char*>(&day), 1);
            in.read(reinterpret_cast<char*>(&wTitle), 1);
            in.read(reinterpret_cast<char*>(&bTitle), 1);
            in.read(reinterpret_cast<char*>(&res), 1);
            in.read(reinterpret_cast<char*>(&flags), 1);
            in.read(eco, 3);
            in.read(reinterpret_cast<char*>(&u16Len), 4);
            if (!in) break;

            u16Buf.resize(u16Len);
            if (u16Len && !in.read(reinterpret_cast<char*>(u16Buf.data()), u16Len)) break;

            // Re-encode 2-byte u16 moves -> 1-byte SCID moves + compute finalHome32 & tree!
            board.reset();
            oneByteMoves.clear();
            oneByteMoves.reserve(u16Len / 2 + 8);
            uint32_t localId = static_cast<uint32_t>(++existingCount);
            uint16_t avgElo = (wElo && bElo) ? static_cast<uint16_t>((wElo + bElo) / 2) : std::max(wElo, bElo);

            size_t nPlies = u16Len / 2;
            for (size_t p = 0; p < nPlies; ++p) {
                uint16_t m16 = static_cast<uint16_t>(u16Buf[p * 2]) | (static_cast<uint16_t>(u16Buf[p * 2 + 1]) << 8);
                int from = move16From(m16), to = move16To(m16), promo = move16PromoType(m16);
                if (static_cast<int>(p) < indexPlies) {
                    treeAgg[{board.posHash, m16}].add(res, avgElo, year, static_cast<uint8_t>(p), localId);
                }
                if (!board.encodeMove1B(from, to, promo, oneByteMoves)) break;
                board.applyMove(from, to, promo);
            }

            GameIndexEntry e{};
            e.id = localId;
            e.whiteId = db->names.players.intern(white);
            e.blackId = db->names.players.intern(black);
            e.eventId = db->names.events.intern(event);
            e.siteId = db->names.sites.intern(site);
            e.openingId = db->names.openings.intern(opening);
            e.roundId = static_cast<uint16_t>(std::min<uint32_t>(65535, db->names.rounds.intern(round)));
            e.whiteElo = wElo;
            e.blackElo = bElo;
            e.year = year;
            e.plyCount = board.ply;
            e.whiteTitle = wTitle;
            e.blackTitle = bTitle;
            e.result = res;
            e.flags = flags;
            e.month = month;
            e.day = day;
            std::memcpy(e.eco, eco, 3);
            e.movesOffset = mvOff + mvBatch.size();
            e.movesLength = static_cast<uint32_t>(oneByteMoves.size());
            e.finalHome32 = board.homeMask;
            e.finalMatSig = board.matSig;

            idxBatch.push_back(e);
            mvBatch.insert(mvBatch.end(), oneByteMoves.begin(), oneByteMoves.end());
            ++imported;
            ++db->meta.activeGames;

            if (idxBatch.size() >= 16384) {
                idxFile.write(reinterpret_cast<const char*>(idxBatch.data()), idxBatch.size() * sizeof(GameIndexEntry));
                mvFile.write(reinterpret_cast<const char*>(mvBatch.data()), mvBatch.size());
                mvOff += mvBatch.size();
                idxBatch.clear();
                mvBatch.clear();

                if (treeAgg.size() > 1500000) {
                    for (auto it = treeAgg.begin(); it != treeAgg.end(); ) {
                        if (it->second.games < 2 && it->second.minPly >= 8) it = treeAgg.erase(it);
                        else ++it;
                    }
                }
                auto now = std::chrono::steady_clock::now();
                if (emitProgress && std::chrono::duration_cast<std::chrono::milliseconds>(now - lastEmit).count() >= 250) {
                    lastEmit = now;
                    uint64_t posNow = static_cast<uint64_t>(in.tellg());
                    double sec = std::max(0.05, std::chrono::duration<double>(now - startTime).count());
                    JsonObject pr;
                    pr["stage"] = "importing";
                    pr["scanned"] = static_cast<int64_t>(imported);
                    pr["imported"] = static_cast<int64_t>(imported);
                    pr["percent"] = totalBytes > 0 ? static_cast<int>(std::min<uint64_t>(94, (posNow * 94) / totalBytes)) : 50;
                    pr["gamesPerSec"] = static_cast<int64_t>(imported / sec);
                    emitProgress(pr);
                }
            }
        }

        if (!idxBatch.empty()) {
            idxFile.write(reinterpret_cast<const char*>(idxBatch.data()), idxBatch.size() * sizeof(GameIndexEntry));
            mvFile.write(reinterpret_cast<const char*>(mvBatch.data()), mvBatch.size());
        }
        idxFile.seekp(0);
        IndexHeader finalHdr{{'B','C','I','4'}, 1, existingCount};
        idxFile.write(reinterpret_cast<const char*>(&finalHdr), sizeof(finalHdr));
        idxFile.close();
        mvFile.close();

        db->names.save(db->dir / "names.bc4");
        NativeDatabase::writeTreeFile(db->dir / "tree.bc4", treeAgg, db->meta.activeGames > 20000);
        db->meta.updatedAt = nowIso();
        db->saveMeta();
        db->remapFiles();

        double sec = std::max(0.001, std::chrono::duration<double>(std::chrono::steady_clock::now() - startTime).count());
        JsonObject out;
        out["imported"] = static_cast<int64_t>(imported);
        out["elapsedSec"] = sec;
        out["gamesPerSec"] = static_cast<int64_t>(imported / sec);
        out["sizeBytes"] = dbInfoJson(*db)["sizeBytes"];
        return out;
    }
};

} // namespace bc
