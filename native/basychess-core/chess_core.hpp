#pragma once
#include <algorithm>
#include <array>
#include <cstdint>
#include <cstring>
#include <string>
#include <string_view>
#include <vector>

#include "polyglot_keys.hpp"

namespace bc {

// Piece codes: 0 = empty, 1..6 = White P,N,B,R,Q,K, 9..14 = Black P,N,B,R,Q,K
enum Piece : uint8_t {
    EMPTY = 0,
    WP = 1, WN = 2, WB = 3, WR = 4, WQ = 5, WK = 6,
    BP = 9, BN = 10, BB = 11, BR = 12, BQ = 13, BK = 14
};

inline constexpr uint8_t PIECE_TYPE_MASK = 7;
inline constexpr uint8_t PIECE_COLOR_BIT = 8;
inline constexpr uint8_t DEAD_SQ = 64;

inline constexpr int8_t KNIGHT_DF[8] = {-1, 1, -2, 2, -2, 2, -1, 1};
inline constexpr int8_t KNIGHT_DR[8] = {-2, -2, -1, -1, 1, 1, 2, 2};
inline constexpr int8_t KING_DF[8]   = {-1, 0, 1, -1, 1, -1, 0, 1};
inline constexpr int8_t KING_DR[8]   = {-1, -1, -1, 0, 0, 1, 1, 1};

// Polyglot piece index (0..11) from Piece code (0..14)
// BP=0, WP=1, BN=2, WN=3, BB=4, WB=5, BR=6, WR=7, BQ=8, WQ=9, BK=10, WK=11
inline constexpr int8_t PIECE_TO_POLYGLOT[16] = {
    -1, 1, 3, 5, 7, 9, 11, -1,
    -1, 0, 2, 4, 6, 8, 10, -1
};

// Material signature shifts (3 bits each -> 30 bits total, counts capped at 7 except pawns capped at 8 via 4 bits?
// Actually 3 bits per minor/major (Q,R,B,N max 7) + 4 bits for P (0..8) = 4*3 + 4 = 16 bits per color = 32 bits exact!
// Layout:
// White: P(bits 0..3), N(4..6), B(7..9), R(10..12), Q(13..15)
// Black: P(bits 16..19), N(20..22), B(23..25), R(26..28), Q(29..31)
inline constexpr uint32_t MAT_INC[16] = {
    0,
    1u << 0,  1u << 4,  1u << 7,  1u << 10, 1u << 13, 0, 0,
    0,
    1u << 16, 1u << 20, 1u << 23, 1u << 26, 1u << 29, 0, 0
};

// Home square bitmask (32 bits for all 32 starting pieces):
// sq 0..7   (a1..h1) -> bit 0..7
// sq 8..15  (a2..h2) -> bit 8..15
// sq 56..63 (a8..h8) -> bit 16..23
// sq 48..55 (a7..h7) -> bit 24..31
inline constexpr uint32_t makeSqHomeBit(int sq) {
    if (sq < 16) return 1u << sq;
    if (sq >= 56) return 1u << (16 + (sq - 56));
    if (sq >= 48) return 1u << (24 + (sq - 48));
    return 0u;
}

inline constexpr std::array<uint32_t, 64> buildSqHomeBits() {
    std::array<uint32_t, 64> a{};
    for (int i = 0; i < 64; ++i) a[i] = makeSqHomeBit(i);
    return a;
}
inline constexpr auto SQ_HOME_BIT = buildSqHomeBits();

inline constexpr uint8_t CASTLE_WK = 1;
inline constexpr uint8_t CASTLE_WQ = 2;
inline constexpr uint8_t CASTLE_BK = 4;
inline constexpr uint8_t CASTLE_BQ = 8;

inline constexpr std::array<uint8_t, 64> buildCastleMask() {
    std::array<uint8_t, 64> m{};
    for (int i = 0; i < 64; ++i) m[i] = 15;
    m[0]  = 15 & ~CASTLE_WQ; // a1
    m[4]  = 15 & ~(CASTLE_WK | CASTLE_WQ); // e1
    m[7]  = 15 & ~CASTLE_WK; // h1
    m[56] = 15 & ~CASTLE_BQ; // a8
    m[60] = 15 & ~(CASTLE_BK | CASTLE_BQ); // e8
    m[63] = 15 & ~CASTLE_BK; // h8
    return m;
}
inline constexpr auto CASTLE_SQ_MASK = buildCastleMask();

// Bitboard attack tables for knights & kings
struct AttackTables {
    uint64_t knight[64]{};
    uint64_t king[64]{};
    uint64_t pawnAtk[2][64]{}; // squares attacked BY a pawn of color c on sq

    constexpr AttackTables() {
        for (int sq = 0; sq < 64; ++sq) {
            int f = sq & 7, r = sq >> 3;
            uint64_t kn = 0, kg = 0;
            for (int i = 0; i < 8; ++i) {
                int nf = f + KNIGHT_DF[i], nr = r + KNIGHT_DR[i];
                if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) kn |= (1ULL << ((nr << 3) | nf));
                int kf = f + KING_DF[i], kr = r + KING_DR[i];
                if (kf >= 0 && kf < 8 && kr >= 0 && kr < 8) kg |= (1ULL << ((kr << 3) | kf));
            }
            knight[sq] = kn;
            king[sq] = kg;
            uint64_t wp = 0, bp = 0;
            if (r < 7) {
                if (f > 0) wp |= (1ULL << (((r + 1) << 3) | (f - 1)));
                if (f < 7) wp |= (1ULL << (((r + 1) << 3) | (f + 1)));
            }
            if (r > 0) {
                if (f > 0) bp |= (1ULL << (((r - 1) << 3) | (f - 1)));
                if (f < 7) bp |= (1ULL << (((r - 1) << 3) | (f + 1)));
            }
            pawnAtk[0][sq] = wp;
            pawnAtk[1][sq] = bp;
        }
    }
};
inline constexpr AttackTables ATK{};

// Compact move representation used in memory & tree.bc4
// bits 0..5: from (0..63), bits 6..11: to (0..63), bits 12..14: promo (0=none, 1=N, 2=B, 3=R, 4=Q)
inline constexpr uint16_t packMove16(int from, int to, int promoType = 0) {
    // promoType is PieceType: 0=none, 2=N->1, 3=B->2, 4=R->3, 5=Q->4
    uint16_t pc = promoType ? static_cast<uint16_t>(promoType - 1) : 0;
    return static_cast<uint16_t>((from & 63) | ((to & 63) << 6) | (pc << 12));
}
inline constexpr int move16From(uint16_t m) { return m & 63; }
inline constexpr int move16To(uint16_t m) { return (m >> 6) & 63; }
inline constexpr int move16PromoType(uint16_t m) {
    int c = (m >> 12) & 7;
    return c ? (c + 1) : 0;
}

inline std::string move16ToUci(uint16_t m) {
    int f = move16From(m), t = move16To(m), pt = move16PromoType(m);
    std::string s;
    s.reserve(5);
    s.push_back(static_cast<char>('a' + (f & 7)));
    s.push_back(static_cast<char>('1' + (f >> 3)));
    s.push_back(static_cast<char>('a' + (t & 7)));
    s.push_back(static_cast<char>('1' + (t >> 3)));
    if (pt == 2) s.push_back('n');
    else if (pt == 3) s.push_back('b');
    else if (pt == 4) s.push_back('r');
    else if (pt == 5) s.push_back('q');
    return s;
}

struct FastBoard {
    uint8_t  sq[64]{};
    uint8_t  pieceSq[2][16]{};
    int8_t   slotAt[64]{};
    uint8_t  turn = 0;         // 0 = White, 1 = Black
    uint8_t  castling = 15;
    int8_t   epSq = -1;
    uint16_t ply = 0;
    uint8_t  whitePawns = 8;
    uint8_t  blackPawns = 8;
    uint8_t  totalPieces = 32;
    uint64_t posHash = 0;      // Polyglot Zobrist (board + castling + turn; EP omitted to match DB keys)
    uint64_t pawnHash = 0;     // Polyglot Zobrist of pawns only (White + Black pawns)
    uint32_t matSig = 0;       // Packed material counts
    uint32_t homeMask = 0xFFFFFFFFu;
    bool     slotsValid = true;

    FastBoard() { reset(); }

    void reset() {
        std::memset(sq, 0, sizeof(sq));
        std::memset(slotAt, -1, sizeof(slotAt));
        static constexpr uint8_t back[8] = {WR, WN, WB, WQ, WK, WB, WN, WR};
        for (int f = 0; f < 8; ++f) {
            sq[f]      = back[f];
            sq[8 + f]  = WP;
            sq[48 + f] = BP;
            sq[56 + f] = static_cast<uint8_t>(back[f] | PIECE_COLOR_BIT);
        }
        // Standard 16 slots per color: slot 0 = King, 1..7 = a,b,c,d,f,g,h back rank, 8..15 = a..h pawns
        static constexpr uint8_t wInit[16] = {4, 0, 1, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15};
        static constexpr uint8_t bInit[16] = {60, 56, 57, 58, 59, 61, 62, 63, 48, 49, 50, 51, 52, 53, 54, 55};
        for (int i = 0; i < 16; ++i) {
            pieceSq[0][i] = wInit[i];
            slotAt[wInit[i]] = static_cast<int8_t>(i);
            pieceSq[1][i] = bInit[i];
            slotAt[bInit[i]] = static_cast<int8_t>(i);
        }
        turn = 0;
        castling = 15;
        epSq = -1;
        ply = 0;
        whitePawns = 8;
        blackPawns = 8;
        totalPieces = 32;
        homeMask = 0xFFFFFFFFu;
        slotsValid = true;
        recomputeHashes();
    }

    void recomputeHashes() {
        uint64_t h = 0, ph = 0;
        uint32_t ms = 0;
        uint8_t wp = 0, bp = 0, tp = 0;
        for (int i = 0; i < 64; ++i) {
            uint8_t p = sq[i];
            if (!p) continue;
            ++tp;
            int pp = PIECE_TO_POLYGLOT[p];
            uint64_t k = POLYGLOT_KEYS[64 * pp + i];
            h ^= k;
            if (p == WP) { ph ^= k; ++wp; }
            else if (p == BP) { ph ^= k; ++bp; }
            ms += MAT_INC[p];
        }
        if (castling & CASTLE_WK) h ^= POLYGLOT_KEYS[768];
        if (castling & CASTLE_WQ) h ^= POLYGLOT_KEYS[769];
        if (castling & CASTLE_BK) h ^= POLYGLOT_KEYS[770];
        if (castling & CASTLE_BQ) h ^= POLYGLOT_KEYS[771];
        if (turn == 0) h ^= POLYGLOT_KEYS[780];
        posHash = h;
        pawnHash = ph;
        matSig = ms;
        whitePawns = wp;
        blackPawns = bp;
        totalPieces = tp;
    }

    // Compute homeMask corresponding to current board state (for target FEN pruning!)
    uint32_t computeCurrentHomeMask() const {
        static constexpr uint8_t back[8] = {WR, WN, WB, WQ, WK, WB, WN, WR};
        uint32_t m = 0;
        for (int f = 0; f < 8; ++f) {
            if (sq[f] == back[f]) m |= (1u << f);
            if (sq[8 + f] == WP) m |= (1u << (8 + f));
            if (sq[56 + f] == static_cast<uint8_t>(back[f] | PIECE_COLOR_BIT)) m |= (1u << (16 + f));
            if (sq[48 + f] == BP) m |= (1u << (24 + f));
        }
        return m;
    }

    bool setFromFen(std::string_view fen) {
        std::memset(sq, 0, sizeof(sq));
        std::memset(slotAt, -1, sizeof(slotAt));
        std::memset(pieceSq, DEAD_SQ, sizeof(pieceSq));

        size_t i = 0;
        while (i < fen.size() && fen[i] == ' ') ++i;
        int rank = 7, file = 0;
        while (i < fen.size() && fen[i] != ' ') {
            char c = fen[i++];
            if (c == '/') { --rank; file = 0; continue; }
            if (c >= '1' && c <= '8') { file += (c - '0'); continue; }
            if (rank < 0 || file > 7) return false;
            uint8_t p = EMPTY;
            switch (c) {
                case 'P': p = WP; break; case 'N': p = WN; break; case 'B': p = WB; break;
                case 'R': p = WR; break; case 'Q': p = WQ; break; case 'K': p = WK; break;
                case 'p': p = BP; break; case 'n': p = BN; break; case 'b': p = BB; break;
                case 'r': p = BR; break; case 'q': p = BQ; break; case 'k': p = BK; break;
                default: return false;
            }
            sq[(rank << 3) | file] = p;
            ++file;
        }
        // Assign slots (king = slot 0, others = 1..15)
        int wCnt = 1, bCnt = 1;
        slotsValid = true;
        for (int s = 0; s < 64; ++s) {
            uint8_t p = sq[s];
            if (!p) continue;
            int side = (p & PIECE_COLOR_BIT) ? 1 : 0;
            if ((p & PIECE_TYPE_MASK) == 6) {
                pieceSq[side][0] = static_cast<uint8_t>(s);
                slotAt[s] = 0;
            } else {
                int& cnt = side == 0 ? wCnt : bCnt;
                if (cnt < 16) {
                    pieceSq[side][cnt] = static_cast<uint8_t>(s);
                    slotAt[s] = static_cast<int8_t>(cnt);
                    ++cnt;
                } else {
                    slotsValid = false;
                }
            }
        }

        while (i < fen.size() && fen[i] == ' ') ++i;
        turn = (i < fen.size() && fen[i] == 'b') ? 1 : 0;
        while (i < fen.size() && fen[i] != ' ') ++i;

        while (i < fen.size() && fen[i] == ' ') ++i;
        castling = 0;
        while (i < fen.size() && fen[i] != ' ') {
            char c = fen[i++];
            if (c == 'K') castling |= CASTLE_WK;
            else if (c == 'Q') castling |= CASTLE_WQ;
            else if (c == 'k') castling |= CASTLE_BK;
            else if (c == 'q') castling |= CASTLE_BQ;
        }

        while (i < fen.size() && fen[i] == ' ') ++i;
        epSq = -1;
        if (i + 1 < fen.size() && fen[i] >= 'a' && fen[i] <= 'h' && fen[i + 1] >= '1' && fen[i + 1] <= '8') {
            epSq = static_cast<int8_t>(((fen[i + 1] - '1') << 3) | (fen[i] - 'a'));
        }

        ply = 0;
        homeMask = computeCurrentHomeMask();
        recomputeHashes();
        return true;
    }

    std::string toFen() const {
        static constexpr char PCHAR[16] = {
            '.', 'P', 'N', 'B', 'R', 'Q', 'K', '.',
            '.', 'p', 'n', 'b', 'r', 'q', 'k', '.'
        };
        std::string out;
        out.reserve(80);
        for (int r = 7; r >= 0; --r) {
            int empty = 0;
            for (int f = 0; f < 8; ++f) {
                uint8_t p = sq[(r << 3) | f];
                if (!p) { ++empty; }
                else {
                    if (empty) { out.push_back(static_cast<char>('0' + empty)); empty = 0; }
                    out.push_back(PCHAR[p]);
                }
            }
            if (empty) out.push_back(static_cast<char>('0' + empty));
            if (r > 0) out.push_back('/');
        }
        out += (turn == 0) ? " w " : " b ";
        if (castling == 0) {
            out.push_back('-');
        } else {
            if (castling & CASTLE_WK) out.push_back('K');
            if (castling & CASTLE_WQ) out.push_back('Q');
            if (castling & CASTLE_BK) out.push_back('k');
            if (castling & CASTLE_BQ) out.push_back('q');
        }
        out.push_back(' ');
        if (epSq >= 0) {
            out.push_back(static_cast<char>('a' + (epSq & 7)));
            out.push_back(static_cast<char>('1' + (epSq >> 3)));
        } else {
            out.push_back('-');
        }
        out += " 0 ";
        out += std::to_string((ply / 2) + 1);
        return out;
    }

    // Fast incremental piece put/remove helpers
    inline void xorPiece(uint8_t p, int s) {
        int pp = PIECE_TO_POLYGLOT[p];
        uint64_t k = POLYGLOT_KEYS[64 * pp + s];
        posHash ^= k;
        if ((p & PIECE_TYPE_MASK) == 1) pawnHash ^= k;
    }

    // Apply a fully resolved move (from, to, promoType 0/2/3/4/5) with incremental hash + slot update
    inline void applyMove(int from, int to, int promoType = 0) {
        uint8_t moving = sq[from];
        uint8_t captured = sq[to];
        uint8_t side = turn;
        uint8_t mtype = moving & PIECE_TYPE_MASK;

        homeMask &= ~(SQ_HOME_BIT[from] | SQ_HOME_BIT[to]);

        // Update castling hash
        uint8_t newCastling = castling & CASTLE_SQ_MASK[from] & CASTLE_SQ_MASK[to];
        if (newCastling != castling) {
            uint8_t diff = castling ^ newCastling;
            if (diff & CASTLE_WK) posHash ^= POLYGLOT_KEYS[768];
            if (diff & CASTLE_WQ) posHash ^= POLYGLOT_KEYS[769];
            if (diff & CASTLE_BK) posHash ^= POLYGLOT_KEYS[770];
            if (diff & CASTLE_BQ) posHash ^= POLYGLOT_KEYS[771];
            castling = newCastling;
        }

        // Handle en passant capture
        int epCapSq = -1;
        if (mtype == 1 && (from & 7) != (to & 7) && captured == EMPTY) {
            epCapSq = (from & 56) | (to & 7);
            captured = sq[epCapSq];
        }

        // Remove captured piece
        if (captured != EMPTY) {
            int capSq = (epCapSq >= 0) ? epCapSq : to;
            xorPiece(captured, capSq);
            matSig -= MAT_INC[captured];
            --totalPieces;
            if (captured == WP) --whitePawns;
            else if (captured == BP) --blackPawns;
            int8_t capSlot = slotAt[capSq];
            if (capSlot >= 0) {
                pieceSq[side ^ 1][capSlot] = DEAD_SQ;
                slotAt[capSq] = -1;
            }
            sq[capSq] = EMPTY;
        }

        // Move piece from -> to
        xorPiece(moving, from);
        uint8_t placed = promoType ? static_cast<uint8_t>(promoType | (side ? PIECE_COLOR_BIT : 0)) : moving;
        xorPiece(placed, to);
        if (promoType) {
            matSig -= MAT_INC[moving];
            matSig += MAT_INC[placed];
            if (moving == WP) --whitePawns;
            else if (moving == BP) --blackPawns;
        }

        int8_t mSlot = slotAt[from];
        sq[from] = EMPTY;
        sq[to] = placed;
        slotAt[from] = -1;
        slotAt[to] = mSlot;
        if (mSlot >= 0) pieceSq[side][mSlot] = static_cast<uint8_t>(to);

        // Handle castling rook move
        if (mtype == 6 && ((to - from) == 2 || (from - to) == 2)) {
            int rFrom, rTo;
            if (to > from) { // O-O
                rFrom = (side == 0) ? 7 : 63;
                rTo   = (side == 0) ? 5 : 61;
            } else {         // O-O-O
                rFrom = (side == 0) ? 0 : 56;
                rTo   = (side == 0) ? 3 : 59;
            }
            homeMask &= ~SQ_HOME_BIT[rFrom];
            uint8_t rook = sq[rFrom];
            xorPiece(rook, rFrom);
            xorPiece(rook, rTo);
            int8_t rSlot = slotAt[rFrom];
            sq[rFrom] = EMPTY;
            sq[rTo] = rook;
            slotAt[rFrom] = -1;
            slotAt[rTo] = rSlot;
            if (rSlot >= 0) pieceSq[side][rSlot] = static_cast<uint8_t>(rTo);
        }

        // Set EP square
        if (mtype == 1 && ((to - from) == 16 || (from - to) == 16)) {
            epSq = static_cast<int8_t>((from + to) >> 1);
        } else {
            epSq = -1;
        }

        turn ^= 1;
        posHash ^= POLYGLOT_KEYS[780];
        ++ply;
    }

    // Encode a move into our SCID-style 1-byte (or 2-byte diagonal queen) buffer BEFORE applyMove!
    inline bool encodeMove1B(int from, int to, int promoType, std::vector<uint8_t>& out) const {
        if (!slotsValid) return false;
        int8_t slot = slotAt[from];
        if (slot < 0 || slot > 15) return false;
        uint8_t p = sq[from];
        uint8_t ptype = p & PIECE_TYPE_MASK;
        int ff = from & 7, fr = from >> 3;
        int tf = to & 7, tr = to >> 3;
        int df = tf - ff, dr = tr - fr;
        uint8_t hi = static_cast<uint8_t>(slot << 4);

        switch (ptype) {
            case 1: { // Pawn
                uint8_t sub = 0;
                if (promoType) {
                    uint8_t pOff = static_cast<uint8_t>(promoType - 2); // 0=N,1=B,2=R,3=Q
                    if (df == 0) sub = static_cast<uint8_t>(4 + pOff);
                    else if (df == -1) sub = static_cast<uint8_t>(8 + pOff);
                    else sub = static_cast<uint8_t>(12 + pOff);
                } else {
                    if (df == 0) sub = (dr == 2 || dr == -2) ? 1 : 0;
                    else if (df == -1) sub = 2;
                    else sub = 3;
                }
                out.push_back(static_cast<uint8_t>(hi | sub));
                return true;
            }
            case 2: { // Knight
                for (uint8_t k = 0; k < 8; ++k) {
                    if (KNIGHT_DF[k] == df && KNIGHT_DR[k] == dr) {
                        out.push_back(static_cast<uint8_t>(hi | k));
                        return true;
                    }
                }
                return false;
            }
            case 3: { // Bishop
                uint8_t sub = (df == dr) ? static_cast<uint8_t>(tf) : static_cast<uint8_t>(8 + tf);
                out.push_back(static_cast<uint8_t>(hi | sub));
                return true;
            }
            case 4: { // Rook
                uint8_t sub = (dr == 0) ? static_cast<uint8_t>(tf) : static_cast<uint8_t>(8 + tr);
                out.push_back(static_cast<uint8_t>(hi | sub));
                return true;
            }
            case 5: { // Queen
                if (dr == 0) {
                    out.push_back(static_cast<uint8_t>(hi | tf));
                } else if (df == 0) {
                    uint8_t rIdx = static_cast<uint8_t>(tr < fr ? tr : tr - 1);
                    out.push_back(static_cast<uint8_t>(hi | (8 + rIdx)));
                } else {
                    out.push_back(static_cast<uint8_t>(hi | 15));
                    out.push_back(static_cast<uint8_t>(to));
                }
                return true;
            }
            case 6: { // King
                if (df == 2) { out.push_back(static_cast<uint8_t>(hi | 8)); return true; }
                if (df == -2) { out.push_back(static_cast<uint8_t>(hi | 9)); return true; }
                for (uint8_t k = 0; k < 8; ++k) {
                    if (KING_DF[k] == df && KING_DR[k] == dr) {
                        out.push_back(static_cast<uint8_t>(hi | k));
                        return true;
                    }
                }
                return false;
            }
            default:
                return false;
        }
    }

    // Ultra-fast 1-byte decoder: decodes (from, to, promoType) from byte stream at ptr, advances ptr!
    inline bool decodeMove1B(const uint8_t*& ptr, const uint8_t* end, int& from, int& to, int& promoType) const {
        if (ptr >= end) return false;
        uint8_t b0 = *ptr++;
        uint8_t slot = b0 >> 4;
        uint8_t sub  = b0 & 15;
        uint8_t fsq  = pieceSq[turn][slot];
        if (fsq >= 64) return false;
        from = fsq;
        promoType = 0;
        uint8_t ptype = sq[fsq] & PIECE_TYPE_MASK;
        int ff = fsq & 7, fr = fsq >> 3;

        switch (ptype) {
            case 1: { // Pawn
                int dir = (turn == 0) ? 1 : -1;
                if (sub == 0) { to = ((fr + dir) << 3) | ff; }
                else if (sub == 1) { to = ((fr + 2 * dir) << 3) | ff; }
                else if (sub == 2) { to = ((fr + dir) << 3) | (ff - 1); }
                else if (sub == 3) { to = ((fr + dir) << 3) | (ff + 1); }
                else if (sub < 8) { to = ((fr + dir) << 3) | ff; promoType = 2 + (sub - 4); }
                else if (sub < 12) { to = ((fr + dir) << 3) | (ff - 1); promoType = 2 + (sub - 8); }
                else { to = ((fr + dir) << 3) | (ff + 1); promoType = 2 + (sub - 12); }
                return true;
            }
            case 2: { // Knight
                to = ((fr + KNIGHT_DR[sub]) << 3) | (ff + KNIGHT_DF[sub]);
                return true;
            }
            case 3: { // Bishop
                if (sub < 8) {
                    int tf = sub;
                    int tr = fr + (tf - ff);
                    to = (tr << 3) | tf;
                } else {
                    int tf = sub - 8;
                    int tr = fr - (tf - ff);
                    to = (tr << 3) | tf;
                }
                return true;
            }
            case 4: { // Rook
                if (sub < 8) to = (fr << 3) | sub;
                else to = ((sub - 8) << 3) | ff;
                return true;
            }
            case 5: { // Queen
                if (sub < 8) {
                    to = (fr << 3) | sub;
                } else if (sub < 15) {
                    int rIdx = sub - 8;
                    int tr = (rIdx < fr) ? rIdx : (rIdx + 1);
                    to = (tr << 3) | ff;
                } else {
                    if (ptr >= end) return false;
                    to = *ptr++;
                }
                return true;
            }
            case 6: { // King
                if (sub == 8) to = from + 2;
                else if (sub == 9) to = from - 2;
                else to = ((fr + KING_DR[sub]) << 3) | (ff + KING_DF[sub]);
                return true;
            }
            default:
                return false;
        }
    }

    // Fast ray-based attack check (is square `target` attacked by `attackerSide`?)
    bool isSquareAttacked(int target, uint8_t attackerSide) const {
        uint8_t colorBit = attackerSide ? PIECE_COLOR_BIT : 0;
        int tf = target & 7, tr = target >> 3;

        // Pawn attacks (check reverse direction)
        uint8_t atkPawn = static_cast<uint8_t>(1 | colorBit);
        int pr = attackerSide == 0 ? (tr - 1) : (tr + 1);
        if (pr >= 0 && pr < 8) {
            if (tf > 0 && sq[(pr << 3) | (tf - 1)] == atkPawn) return true;
            if (tf < 7 && sq[(pr << 3) | (tf + 1)] == atkPawn) return true;
        }

        // Knight attacks
        uint8_t atkKnight = static_cast<uint8_t>(2 | colorBit);
        for (int i = 0; i < 8; ++i) {
            int nf = tf + KNIGHT_DF[i], nr = tr + KNIGHT_DR[i];
            if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8 && sq[(nr << 3) | nf] == atkKnight) return true;
        }

        // King attacks
        uint8_t atkKing = static_cast<uint8_t>(6 | colorBit);
        int ksq = pieceSq[attackerSide][0];
        if (ksq < 64) {
            int kf = ksq & 7, kr = ksq >> 3;
            int df = kf - tf, dr = kr - tr;
            if (df >= -1 && df <= 1 && dr >= -1 && dr <= 1 && (df != 0 || dr != 0)) return true;
        }

        // Orthogonal sliders (Rook / Queen)
        uint8_t atkR = static_cast<uint8_t>(4 | colorBit);
        uint8_t atkQ = static_cast<uint8_t>(5 | colorBit);
        static constexpr int ODF[4] = {1, -1, 0, 0};
        static constexpr int ODR[4] = {0, 0, 1, -1};
        for (int d = 0; d < 4; ++d) {
            int f = tf + ODF[d], r = tr + ODR[d];
            while (f >= 0 && f < 8 && r >= 0 && r < 8) {
                uint8_t p = sq[(r << 3) | f];
                if (p) {
                    if (p == atkR || p == atkQ) return true;
                    break;
                }
                f += ODF[d]; r += ODR[d];
            }
        }

        // Diagonal sliders (Bishop / Queen)
        uint8_t atkB = static_cast<uint8_t>(3 | colorBit);
        static constexpr int DDF[4] = {1, 1, -1, -1};
        static constexpr int DDR[4] = {1, -1, 1, -1};
        for (int d = 0; d < 4; ++d) {
            int f = tf + DDF[d], r = tr + DDR[d];
            while (f >= 0 && f < 8 && r >= 0 && r < 8) {
                uint8_t p = sq[(r << 3) | f];
                if (p) {
                    if (p == atkB || p == atkQ) return true;
                    break;
                }
                f += DDF[d]; r += DDR[d];
            }
        }
        return false;
    }

    // Check if sliding path between from and to is clear (exclusive of endpoints)
    bool isPathClear(int from, int to) const {
        int ff = from & 7, fr = from >> 3;
        int tf = to & 7, tr = to >> 3;
        int df = (tf > ff) ? 1 : (tf < ff ? -1 : 0);
        int dr = (tr > fr) ? 1 : (tr < fr ? -1 : 0);
        int f = ff + df, r = fr + dr;
        while (f != tf || r != tr) {
            if (sq[(r << 3) | f] != EMPTY) return false;
            f += df; r += dr;
        }
        return true;
    }

    // Test if pseudo-legal move leaves own king in check (fast temporary board swap)
    bool leavesKingInCheck(int from, int to) {
        uint8_t side = turn;
        uint8_t moving = sq[from];
        uint8_t captured = sq[to];
        int epCapSq = -1;
        uint8_t epCap = EMPTY;
        if ((moving & PIECE_TYPE_MASK) == 1 && (from & 7) != (to & 7) && captured == EMPTY) {
            epCapSq = (from & 56) | (to & 7);
            epCap = sq[epCapSq];
            sq[epCapSq] = EMPTY;
        }
        sq[from] = EMPTY;
        sq[to] = moving;
        int ksq = ((moving & PIECE_TYPE_MASK) == 6) ? to : static_cast<int>(pieceSq[side][0]);
        bool inCheck = (ksq < 64) ? isSquareAttacked(ksq, side ^ 1) : false;
        sq[from] = moving;
        sq[to] = captured;
        if (epCapSq >= 0) sq[epCapSq] = epCap;
        return inCheck;
    }

    // Check if piece on `from` can pseudo-legally reach `to` (for SAN disambiguation)
    bool canPieceReach(int from, int to, uint8_t ptype) const {
        int ff = from & 7, fr = from >> 3;
        int tf = to & 7, tr = to >> 3;
        int df = tf - ff, dr = tr - fr;
        int adf = df < 0 ? -df : df;
        int adr = dr < 0 ? -dr : dr;
        switch (ptype) {
            case 2: return (adf == 1 && adr == 2) || (adf == 2 && adr == 1);
            case 3: return (adf == adr && adf > 0) && isPathClear(from, to);
            case 4: return ((df == 0) != (dr == 0)) && isPathClear(from, to);
            case 5: return ((df == 0 || dr == 0 || adf == adr) && (df != 0 || dr != 0)) && isPathClear(from, to);
            case 6: return adf <= 1 && adr <= 1 && (df != 0 || dr != 0);
            default: return false;
        }
    }

    // Ultra-fast SAN parser: resolves SAN string -> (from, to, promoType)
    bool parseSanMove(std::string_view raw, int& outFrom, int& outTo, int& outPromo) {
        // Strip trailing +, #, !, ?
        size_t len = raw.size();
        while (len > 0 && (raw[len - 1] == '+' || raw[len - 1] == '#' || raw[len - 1] == '!' || raw[len - 1] == '?')) {
            --len;
        }
        if (len < 2) return false;
        std::string_view s = raw.substr(0, len);
        outPromo = 0;

        // Castling
        if (s[0] == 'O' || s[0] == '0') {
            int r = (turn == 0) ? 0 : 56;
            if (len >= 5 && (s == "O-O-O" || s == "0-0-0")) {
                outFrom = r + 4;
                outTo = r + 2;
                return sq[outFrom] == static_cast<uint8_t>(6 | (turn ? PIECE_COLOR_BIT : 0));
            }
            if (len >= 3 && (s == "O-O" || s == "0-0")) {
                outFrom = r + 4;
                outTo = r + 6;
                return sq[outFrom] == static_cast<uint8_t>(6 | (turn ? PIECE_COLOR_BIT : 0));
            }
            return false;
        }

        // Promotion suffix (=Q or Q at end)
        if (len >= 3) {
            char last = s[len - 1];
            int pt = 0;
            if (last == 'Q' || last == 'q') pt = 5;
            else if (last == 'R' || last == 'r') pt = 4;
            else if (last == 'B' || last == 'b') pt = 3;
            else if (last == 'N' || last == 'n') pt = 2;
            if (pt && (s[len - 2] == '=' || (s[len - 2] >= '1' && s[len - 2] <= '8'))) {
                outPromo = pt;
                len -= (s[len - 2] == '=') ? 2 : 1;
                s = s.substr(0, len);
            }
        }
        if (len < 2) return false;

        // Destination square is last 2 chars
        char tfChar = s[len - 2];
        char trChar = s[len - 1];
        if (tfChar < 'a' || tfChar > 'h' || trChar < '1' || trChar > '8') return false;
        int tf = tfChar - 'a';
        int tr = trChar - '1';
        int to = (tr << 3) | tf;
        outTo = to;

        uint8_t colorBit = turn ? PIECE_COLOR_BIT : 0;

        // Pawn move (starts with lowercase file a..h)
        if (s[0] >= 'a' && s[0] <= 'h') {
            int ff = s[0] - 'a';
            uint8_t myPawn = static_cast<uint8_t>(1 | colorBit);
            int dir = (turn == 0) ? 1 : -1;
            if (ff == tf) {
                // Push 1 or 2
                int r1 = tr - dir;
                if (r1 >= 0 && r1 < 8 && sq[(r1 << 3) | ff] == myPawn) {
                    outFrom = (r1 << 3) | ff;
                    return true;
                }
                int r2 = tr - 2 * dir;
                if (r2 >= 0 && r2 < 8 && sq[(r2 << 3) | ff] == myPawn && sq[(r1 << 3) | ff] == EMPTY) {
                    outFrom = (r2 << 3) | ff;
                    return true;
                }
                return false;
            } else {
                // Capture (or en passant)
                int r1 = tr - dir;
                if (r1 >= 0 && r1 < 8 && sq[(r1 << 3) | ff] == myPawn) {
                    outFrom = (r1 << 3) | ff;
                    return true;
                }
                return false;
            }
        }

        // Piece move (N, B, R, Q, K)
        uint8_t ptype = 0;
        switch (s[0]) {
            case 'N': ptype = 2; break;
            case 'B': ptype = 3; break;
            case 'R': ptype = 4; break;
            case 'Q': ptype = 5; break;
            case 'K': ptype = 6; break;
            default: return false;
        }
        uint8_t myPiece = static_cast<uint8_t>(ptype | colorBit);

        // Disambiguation between index 1 and len-2 (ignore 'x')
        int disFile = -1, disRank = -1;
        for (size_t k = 1; k + 2 < len; ++k) {
            char c = s[k];
            if (c >= 'a' && c <= 'h') disFile = c - 'a';
            else if (c >= '1' && c <= '8') disRank = c - '1';
        }

        // Collect candidates from piece slots (or full scan if slots invalid)
        int cands[16];
        int nCand = 0;
        if (ptype == 6) {
            int ksq = pieceSq[turn][0];
            if (ksq < 64 && sq[ksq] == myPiece) {
                outFrom = ksq;
                return true;
            }
            return false;
        }
        if (slotsValid) {
            for (int sl = 1; sl < 16; ++sl) {
                int fsq = pieceSq[turn][sl];
                if (fsq >= 64 || sq[fsq] != myPiece) continue;
                if (disFile >= 0 && (fsq & 7) != disFile) continue;
                if (disRank >= 0 && (fsq >> 3) != disRank) continue;
                if (canPieceReach(fsq, to, ptype)) cands[nCand++] = fsq;
            }
        } else {
            for (int fsq = 0; fsq < 64; ++fsq) {
                if (sq[fsq] != myPiece) continue;
                if (disFile >= 0 && (fsq & 7) != disFile) continue;
                if (disRank >= 0 && (fsq >> 3) != disRank) continue;
                if (canPieceReach(fsq, to, ptype)) cands[nCand++] = fsq;
            }
        }

        if (nCand == 1) {
            outFrom = cands[0];
            return true;
        }
        if (nCand > 1) {
            for (int c = 0; c < nCand; ++c) {
                if (!leavesKingInCheck(cands[c], to)) {
                    outFrom = cands[c];
                    return true;
                }
            }
            outFrom = cands[0];
            return true;
        }
        return false;
    }

    // Format a move into standard SAN (called BEFORE applyMove!)
    std::string moveToSan(int from, int to, int promoType = 0) {
        uint8_t moving = sq[from];
        uint8_t ptype = moving & PIECE_TYPE_MASK;
        int ff = from & 7, fr = from >> 3;
        int tf = to & 7, tr = to >> 3;

        if (ptype == 6 && (tf - ff == 2)) return "O-O";
        if (ptype == 6 && (ff - tf == 2)) return "O-O-O";

        bool isCap = (sq[to] != EMPTY) || (ptype == 1 && ff != tf);
        std::string san;
        san.reserve(7);

        if (ptype == 1) {
            if (isCap) {
                san.push_back(static_cast<char>('a' + ff));
                san.push_back('x');
            }
            san.push_back(static_cast<char>('a' + tf));
            san.push_back(static_cast<char>('1' + tr));
            if (promoType) {
                san.push_back('=');
                static constexpr char PC[6] = {'?', '?', 'N', 'B', 'R', 'Q'};
                san.push_back(PC[promoType]);
            }
        } else {
            static constexpr char PC[7] = {'?', '?', 'N', 'B', 'R', 'Q', 'K'};
            san.push_back(PC[ptype]);
            // Disambiguation
            if (ptype != 6) {
                bool needFile = false, needRank = false, anyOther = false;
                for (int sl = 1; sl < 16; ++sl) {
                    int osq = slotsValid ? pieceSq[turn][sl] : -1;
                    if (!slotsValid) break;
                    if (osq >= 64 || osq == from || sq[osq] != moving) continue;
                    if (canPieceReach(osq, to, ptype) && !leavesKingInCheck(osq, to)) {
                        anyOther = true;
                        if ((osq & 7) == ff) needRank = true;
                        else needFile = true;
                    }
                }
                if (!slotsValid) {
                    for (int osq = 0; osq < 64; ++osq) {
                        if (osq == from || sq[osq] != moving) continue;
                        if (canPieceReach(osq, to, ptype) && !leavesKingInCheck(osq, to)) {
                            anyOther = true;
                            if ((osq & 7) == ff) needRank = true;
                            else needFile = true;
                        }
                    }
                }
                if (anyOther) {
                    if (!needFile && !needRank) needFile = true;
                    if (needFile) san.push_back(static_cast<char>('a' + ff));
                    if (needRank) san.push_back(static_cast<char>('1' + fr));
                }
            }
            if (isCap) san.push_back('x');
            san.push_back(static_cast<char>('a' + tf));
            san.push_back(static_cast<char>('1' + tr));
        }

        // Check if move gives check (+)
        FastBoard copy = *this;
        copy.applyMove(from, to, promoType);
        int oppKing = copy.pieceSq[copy.turn][0];
        if (oppKing < 64 && copy.isSquareAttacked(oppKing, turn)) {
            san.push_back('+');
        }
        return san;
    }
};

} // namespace bc
