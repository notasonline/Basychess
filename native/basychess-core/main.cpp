#include <chrono>
#include <cstdio>
#include <filesystem>
#include <iostream>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

#ifdef _WIN32
#include <fcntl.h>
#include <io.h>
#endif

#include "database_bc4.hpp"

using namespace bc;

static std::mutex g_outMutex;
static std::mutex g_engineMutex;

static void sendJsonLine(const JsonObject& obj) {
    std::string line = stringifyJson(JsonValue(obj));
    line.push_back('\n');
    std::lock_guard<std::mutex> lk(g_outMutex);
    std::fwrite(line.data(), 1, line.size(), stdout);
    std::fflush(stdout);
}

static int runBenchmark(const std::string& pgnPath) {
    namespace fs = std::filesystem;
    fs::path tmpDir = fs::temp_directory_path() / "basychess_cpp_bench";
    std::error_code ec;
    fs::remove_all(tmpDir, ec);
    fs::create_directories(tmpDir);

    BC4Engine engine(tmpDir);
    auto dbInfo = engine.createDatabase("Bench", "C++20 BC4 Benchmark", "bench");
    std::string dbId = dbInfo["id"].asString();

    std::cerr << "[BENCH] Importing " << pgnPath << " with "
              << std::thread::hardware_concurrency() << " threads...\n";
    auto imp = engine.importPgnFile(dbId, pgnPath, 22, 0, 0, 0, nullptr);
    auto infoAfter = engine.dbInfoJson(*engine.getDb(dbId));
    double sizeMb = infoAfter["sizeBytes"].asDouble() / (1024.0 * 1024.0);
    std::cerr << "[BENCH] Imported: " << imp["imported"].asInt()
              << " games in " << imp["elapsedSec"].asDouble() << "s ("
              << imp["gamesPerSec"].asInt() << " games/s) | Disk size: "
              << sizeMb << " MB (" << (infoAfter["sizeBytes"].asDouble() / std::max<int64_t>(1, imp["imported"].asInt()))
              << " bytes/game)\n";

    // Test 1: Opening Tree query (ply 1: after 1.e4)
    auto t0 = std::chrono::steady_clock::now();
    auto exp1 = engine.queryExplorer(dbId, "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1");
    double ms1 = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t0).count();
    std::cerr << "[BENCH] Opening Tree (1.e4): " << ms1 << " ms | total="
              << exp1["totalGames"].asInt() << " | moves=" << exp1["moves"].asArray().size() << "\n";

    // Test 2: Exact Board Filter across full DB (after 1.e4 c5 2.Nf3)
    JsonObject fObj;
    fObj["databaseId"] = dbId;
    fObj["boardFilterMode"] = "exact";
    fObj["boardFen"] = "rnbqkbnr/pp1ppppp/8/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2";
    fObj["page"] = 1;
    fObj["pageSize"] = 10;
    t0 = std::chrono::steady_clock::now();
    auto qRes = engine.queryGames(JsonValue(fObj));
    double ms2 = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t0).count();
    std::cerr << "[BENCH] Exact Board Filter (1.e4 c5 2.Nf3): " << ms2 << " ms | matches="
              << qRes["total"].asInt() << "\n";

    // Test 3: Deep Move-15+ Tree fallback (grab position at ply 24 of game #1!)
    auto* db = engine.getDb(dbId);
    if (db && db->totalEntries > 0) {
        const auto& e0 = db->entries()[0];
        FastBoard b;
        const uint8_t* ptr = db->movesMap.data() + e0.movesOffset;
        const uint8_t* end = ptr + e0.movesLength;
        for (int p = 0; p < 24 && ptr < end; ++p) {
            int fr = 0, to = 0, pr = 0;
            if (!b.decodeMove1B(ptr, end, fr, to, pr)) break;
            b.applyMove(fr, to, pr);
        }
        std::string deepFen = b.toFen();
        t0 = std::chrono::steady_clock::now();
        auto expDeep = engine.queryExplorer(dbId, deepFen);
        double ms3 = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t0).count();
        std::cerr << "[BENCH] Deep Move-24 Tree fallback: " << ms3 << " ms | total="
                  << expDeep["totalGames"].asInt() << " | moves=" << expDeep["moves"].asArray().size() << "\n";

        // Test 4: Player search
        t0 = std::chrono::steady_clock::now();
        auto pl = engine.searchPlayers(dbId, "", 0, {}, 20);
        double ms4 = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t0).count();
        std::cerr << "[BENCH] Player Search: " << ms4 << " ms | top players=" << pl.size() << "\n";

        // Test 5: PGN Reconstruction check
        auto fg = db->getFullGameJson(1);
        std::string pgn = fg.getString("pgn");
        std::cerr << "[BENCH] Reconstructed Game #1 PGN (" << pgn.size() << " bytes):\n"
                  << pgn.substr(0, std::min<size_t>(240, pgn.size())) << "\n";
    }

    engine.deleteDatabase(dbId);
    fs::remove_all(tmpDir, ec);
    return 0;
}

int main(int argc, char** argv) {
#ifdef _WIN32
    _setmode(_fileno(stdin), _O_BINARY);
    _setmode(_fileno(stdout), _O_BINARY);
    SetConsoleOutputCP(CP_UTF8);
    SetConsoleCP(CP_UTF8);
#endif

    std::string dataDir = "./data";
    for (int i = 1; i < argc; ++i) {
        std::string arg = argv[i];
        if (arg == "--bench" && i + 1 < argc) {
            return runBenchmark(argv[i + 1]);
        }
        if (arg == "--data-dir" && i + 1 < argc) {
            dataDir = argv[++i];
        }
    }

    BC4Engine engine(dataDir);
    std::thread bgWorker;

    auto joinWorkerIfDone = [&]() {
        if (bgWorker.joinable()) bgWorker.join();
    };

    // Signal ready on startup
    {
        JsonObject ready;
        ready["event"] = "ready";
        ready["engine"] = "basychess-core-cpp";
        ready["version"] = "2.0.0";
        ready["threads"] = static_cast<int64_t>(std::thread::hardware_concurrency());
        sendJsonLine(ready);
    }

    std::string line;
    while (std::getline(std::cin, line)) {
        if (!line.empty() && line.back() == '\r') line.pop_back();
        if (line.empty()) continue;

        JsonValue req = parseJson(line);
        std::string cmd = req.getString("cmd");
        std::string reqId = req.getString("reqId");

        if (cmd == "quit" || cmd == "exit") {
            engine.requestCancel();
            joinWorkerIfDone();
            break;
        }

        if (cmd == "cancel") {
            engine.requestCancel();
            JsonObject r;
            r["reqId"] = reqId;
            r["ok"] = true;
            sendJsonLine(r);
            continue;
        }

        if (cmd == "ping") {
            JsonObject d;
            d["engine"] = "basychess-core-cpp";
            d["version"] = "2.0.0";
            d["threads"] = static_cast<int64_t>(std::thread::hardware_concurrency());
            JsonObject r;
            r["reqId"] = reqId;
            r["ok"] = true;
            r["data"] = std::move(d);
            sendJsonLine(r);
            continue;
        }

        // Async long-running import commands run on bgWorker so cancel works immediately!
        if (cmd == "import_pgn" || cmd == "import_u16_dump") {
            joinWorkerIfDone();
            bgWorker = std::thread([&engine, req, cmd, reqId]() {
                try {
                    std::lock_guard<std::mutex> lk(g_engineMutex);
                    std::string dbId = req.getString("databaseId");
                    std::string filePath = req.getString("filePath");
                    int indexPlies = static_cast<int>(req.getInt("indexPlies", 22));
                    auto emitProg = [reqId, dbId](const JsonObject& pr) {
                        JsonObject msg = pr;
                        msg["event"] = "progress";
                        msg["reqId"] = reqId;
                        msg["databaseId"] = dbId;
                        sendJsonLine(msg);
                    };
                    JsonObject res;
                    if (cmd == "import_pgn") {
                        int minElo = static_cast<int>(req.getInt("minElo", 0));
                        int minYear = static_cast<int>(req.getInt("minYear", 0));
                        int64_t maxGames = req.getInt("maxGames", 0);
                        bool skipDuplicates = req.getBool("skipDuplicates", false);
                        res = engine.importPgnFile(dbId, filePath, indexPlies, minElo, minYear, maxGames, emitProg, skipDuplicates);
                    } else {
                        res = engine.importBinaryU16Dump(dbId, filePath, indexPlies, emitProg);
                    }
                    JsonObject r;
                    r["reqId"] = reqId;
                    r["ok"] = true;
                    r["data"] = std::move(res);
                    sendJsonLine(r);
                } catch (const std::exception& ex) {
                    JsonObject r;
                    r["reqId"] = reqId;
                    r["ok"] = false;
                    r["error"] = ex.what();
                    sendJsonLine(r);
                }
            });
            continue;
        }

        // Synchronous fast commands
        try {
            std::lock_guard<std::mutex> lk(g_engineMutex);
            JsonObject resp;
            resp["reqId"] = reqId;
            resp["ok"] = true;

            if (cmd == "list_databases") {
                resp["data"] = engine.listDatabases();
            } else if (cmd == "create_database") {
                resp["data"] = engine.createDatabase(
                    req.getString("name"),
                    req.getString("description"),
                    req.getString("source", "local"),
                    req.getString("id")
                );
            } else if (cmd == "rename_database") {
                resp["data"] = engine.renameDatabase(
                    req.getString("id"),
                    req.getString("name"),
                    req.getString("description"),
                    req.has("description")
                );
            } else if (cmd == "delete_database") {
                resp["data"] = engine.deleteDatabase(req.getString("id"));
            } else if (cmd == "import_pgn_text") {
                resp["data"] = engine.importPgnText(
                    req.getString("databaseId"),
                    req.getString("text"),
                    static_cast<int>(req.getInt("indexPlies", 22))
                );
            } else if (cmd == "query_games") {
                resp["data"] = engine.queryGames(req.get("filter"));
            } else if (cmd == "get_game") {
                uint64_t gid = static_cast<uint64_t>(req.getInt("gameId", 0));
                auto* db = engine.getDbByGlobalId(gid);
                if (!db) resp["data"] = nullptr;
                else resp["data"] = db->getFullGameJson(globalIdLocal(gid));
            } else if (cmd == "save_game") {
                resp["data"] = engine.saveGame(
                    req.getString("databaseId"),
                    static_cast<uint64_t>(req.getInt("gameId", 0)),
                    req.getString("pgn"),
                    req.get("reportJson"),
                    req.get("whiteAccuracy"),
                    req.get("blackAccuracy")
                );
            } else if (cmd == "delete_game") {
                resp["data"] = engine.deleteGame(static_cast<uint64_t>(req.getInt("gameId", 0)));
            } else if (cmd == "delete_games" || cmd == "restore_games") {
                std::vector<uint64_t> gids;
                if (req.get("gameIds").isArray()) {
                    for (const auto& v : req.get("gameIds").asArray()) {
                        int64_t idVal = v.asInt(0);
                        if (idVal > 0) gids.push_back(static_cast<uint64_t>(idVal));
                    }
                }
                resp["data"] = engine.setDeletedFlagBatch(gids, cmd == "delete_games");
            } else if (cmd == "copy_game") {
                uint64_t gid = static_cast<uint64_t>(req.getInt("gameId", 0));
                std::string targetDb = req.getString("targetDatabaseId");
                auto* srcDb = engine.getDbByGlobalId(gid);
                if (!srcDb) {
                    resp["data"] = nullptr;
                } else {
                    auto fg = srcDb->getFullGameJson(globalIdLocal(gid));
                    if (fg.isNull()) resp["data"] = nullptr;
                    else resp["data"] = engine.saveGame(targetDb, 0, fg.getString("pgn"), fg.get("reportJson"), fg.get("whiteAccuracy"), fg.get("blackAccuracy"));
                }
            } else if (cmd == "query_explorer") {
                resp["data"] = engine.queryExplorer(
                    req.getString("databaseId", "__all__"),
                    req.getString("fen"),
                    static_cast<int>(req.getInt("minElo", 0)),
                    static_cast<int>(req.getInt("yearFrom", 0)),
                    static_cast<int>(req.getInt("yearTo", 0))
                );
            } else if (cmd == "search_players") {
                std::vector<std::string> titles;
                if (req.get("titles").isArray()) {
                    for (const auto& t : req.get("titles").asArray()) titles.push_back(t.asString());
                }
                resp["data"] = engine.searchPlayers(
                    req.getString("databaseId", "__all__"),
                    req.getString("q"),
                    static_cast<int>(req.getInt("minElo", 0)),
                    titles,
                    static_cast<int>(req.getInt("limit", 150))
                );
            } else if (cmd == "player_profile") {
                resp["data"] = engine.playerProfile(
                    req.getString("databaseId", "__all__"),
                    req.getString("name"),
                    static_cast<int>(req.getInt("yearFrom", 0))
                );
            } else if (cmd == "rename_players") {
                std::vector<std::string> oldNames;
                if (req.get("oldNames").isArray()) {
                    for (const auto& nm : req.get("oldNames").asArray()) {
                        oldNames.push_back(nm.asString());
                    }
                }
                resp["data"] = engine.renamePlayers(
                    req.getString("databaseId", "__all__"),
                    oldNames,
                    req.getString("newName"),
                    req.getString("titleMode", "keep"),
                    req.getString("newTitle", "")
                );
            } else if (cmd == "find_duplicate_players") {
                resp["data"] = engine.findDuplicatePlayers(
                    req.getString("databaseId", "__all__"),
                    req.getString("q"),
                    static_cast<int>(req.getInt("limit", 80))
                );
            } else if (cmd == "reload_databases") {
                engine.reloadAll();
                resp["data"] = engine.listDatabases();
            } else if (cmd == "create_from_filter") {
                resp["data"] = engine.createFromFilter(
                    req.getString("name"),
                    req.getString("description"),
                    req.get("filter")
                );
            } else if (cmd == "append_from_filter") {
                resp["data"] = engine.appendFromFilter(
                    req.getString("targetDatabaseId"),
                    req.get("filter"),
                    req.getBool("skipDuplicates", true)
                );
            } else if (cmd == "export_filtered") {
                uint64_t cnt = engine.exportFiltered(
                    req.get("filter"),
                    req.getString("format", "pgn"),
                    req.getString("outPath")
                );
                JsonObject d;
                d["exported"] = static_cast<int64_t>(cnt);
                resp["data"] = std::move(d);
            } else if (cmd == "compact_database") {
                resp["data"] = engine.compactDatabase(req.getString("databaseId"));
            } else {
                resp["ok"] = false;
                resp["error"] = "Unknown command: " + cmd;
            }
            sendJsonLine(resp);
        } catch (const std::exception& ex) {
            JsonObject resp;
            resp["reqId"] = reqId;
            resp["ok"] = false;
            resp["error"] = ex.what();
            sendJsonLine(resp);
        }
    }

    engine.requestCancel();
    joinWorkerIfDone();
    return 0;
}
