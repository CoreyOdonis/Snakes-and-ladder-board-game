import { Server } from "socket.io";
import type { Server as HttpServer } from "http";
import { logger } from "../lib/logger";
import {
  rooms,
  getOrCreateRoom,
  joinRoom,
  startGame,
  rollDice,
  removePlayer,
} from "./logic";
import { recordGameEnd, getTopPlayers } from "../lib/sqlite";
import {
  tournaments,
  matchRooms,
  createTournament,
  joinTournament,
  startTournament,
  activateMatch,
  recordMatchResult,
  countTotalMatches,
  getMatchNumber,
} from "./tournament";

export function setupSocket(httpServer: HttpServer): void {
  const io = new Server(httpServer, {
    path: "/api/socket.io",
    cors: { origin: "*" },
  });

  io.on("connection", (socket) => {
    logger.info({ socketId: socket.id }, "Socket connected");

    let currentRoomId:       string | null = null;
    let currentTournamentId: string | null = null;
    let myTournamentName:    string | null = null;

    /* ─────────────────────────────────────────────
       REGULAR GAME EVENTS
    ───────────────────────────────────────────── */
    socket.on("join_room", ({ roomId, playerName, country, mapId }: { roomId: string; playerName: string; country?: string; mapId?: string }) => {
      const id   = roomId.toUpperCase().trim();
      const ctry = (country ?? '').trim();
      const mid  = (mapId ?? 'lagos').toLowerCase().trim();
      if (!id || !playerName?.trim()) {
        socket.emit("error", "Room code and name are required.");
        return;
      }

      const room       = getOrCreateRoom(id, socket.id, playerName.trim(), ctry, mid);
      const joinResult = joinRoom(room, socket.id, playerName.trim(), ctry);

      if (!joinResult.ok) {
        socket.emit("error", joinResult.error);
        return;
      }

      currentRoomId = id;
      socket.join(id);
      io.to(id).emit("room_state", room);

      try {
        socket.emit("leaderboard_update", getTopPlayers(10));
      } catch (e) {
        logger.warn({ err: e }, "Failed to fetch leaderboard on join");
      }
    });

    socket.on("start_game", () => {
      if (!currentRoomId) return;
      const room = rooms.get(currentRoomId);
      if (!room) return;

      const result = startGame(room, socket.id);
      if (!result.ok) { socket.emit("error", result.error); return; }

      io.to(currentRoomId).emit("room_state", room);
    });

    socket.on("roll_dice", () => {
      if (!currentRoomId) return;
      const room = rooms.get(currentRoomId);
      if (!room) return;

      const result = rollDice(room, socket.id);
      if (!result.ok) { socket.emit("error", result.error); return; }

      io.to(currentRoomId).emit("roll_result", result.result);

      if (result.result?.won) {
        const winnerName = result.result.playerName;
        const allPlayers = room.players.map(p => ({
          name:     p.name,
          country:  p.country ?? '',
          bonusXp:  p.ladderCount * 5 + p.snakeCount * 2,
        }));
        try {
          recordGameEnd(winnerName, allPlayers);
          io.emit("leaderboard_update", getTopPlayers(10));
          // Notify each player of their XP breakdown
          room.players.forEach(p => {
            const isWinner = p.name === winnerName;
            const baseXp   = isWinner ? 50 : 10;
            const bonusXp  = p.ladderCount * 5 + p.snakeCount * 2;
            io.to(p.id).emit("xp_awarded", {
              baseXp,
              bonusXp,
              totalXp:  baseXp + bonusXp,
              isWinner,
            });
          });
        } catch (e) {
          logger.warn({ err: e }, "Failed to update leaderboard");
        }

        // Tournament advancement
        const tm = matchRooms.get(currentRoomId);
        if (tm) {
          const tstate = tournaments.get(tm.tournamentId);
          if (tstate) {
            const { nextMatch, isDone } = recordMatchResult(
              tstate, tm.matchId,
              result.result.playerId, result.result.playerName,
            );

            // Delay so the win screen plays out before bracket transition
            setTimeout(() => {
              // Tell all tournament members to return to bracket view
              io.to(tm.tournamentId).emit("tournament_match_end", {
                matchId:    tm.matchId,
                winnerId:   result.result!.playerId,
                winnerName: result.result!.playerName,
              });

              if (isDone) {
                io.to(tm.tournamentId).emit("tournament_complete", {
                  champion: tstate.champion,
                });
              } else if (nextMatch) {
                const roomId  = activateMatch(tstate, nextMatch);
                if (roomId && nextMatch.p1 && nextMatch.p2) {
                  const total   = countTotalMatches(tstate);
                  const matchNo = getMatchNumber(tstate, nextMatch.matchId);
                  const rLabel  = tstate.rounds[nextMatch.roundIdx]?.label ?? '';

                  io.to(nextMatch.p1.id).emit("tournament_match_start", {
                    matchId: nextMatch.matchId, roomId,
                    roundLabel: rLabel, matchNum: matchNo, totalMatches: total,
                    opponentName: nextMatch.p2.name,
                  });
                  io.to(nextMatch.p2.id).emit("tournament_match_start", {
                    matchId: nextMatch.matchId, roomId,
                    roundLabel: rLabel, matchNum: matchNo, totalMatches: total,
                    opponentName: nextMatch.p1.name,
                  });
                }
              }

              io.to(tm.tournamentId).emit("tournament_state", tstate);
            }, 4500);
          }
        }
      }

      setTimeout(() => {
        io.to(currentRoomId!).emit("room_state", room);
      }, result.result?.snake || result.result?.ladder ? 900 : 0);
    });

    /* ─────────────────────────────────────────────
       TOURNAMENT EVENTS
    ───────────────────────────────────────────── */
    socket.on("create_tournament", (payload: { playerName: string; size: 4 | 8 }) => {
      logger.info({ payload }, "create_tournament received");
      try {
        const { playerName, size } = payload ?? {};
        if (!playerName?.trim()) { socket.emit("error", "Name required."); return; }

        const tid   = Math.random().toString(36).slice(2, 8).toUpperCase();
        const state = createTournament(tid, socket.id, playerName.trim(), (size || 4) as 4 | 8);

        currentTournamentId = tid;
        myTournamentName    = playerName.trim();
        socket.join(tid);
        logger.info({ tid, players: state.players.length }, "Emitting tournament_state");
        socket.emit("tournament_state", state);
      } catch (err) {
        logger.error({ err }, "create_tournament handler error");
        socket.emit("error", "Failed to create tournament.");
      }
    });

    socket.on("join_tournament", ({ tournamentId, playerName }: { tournamentId: string; playerName: string }) => {
      const tid = tournamentId?.toUpperCase().trim();
      if (!tid || !playerName?.trim()) { socket.emit("error", "Code and name required."); return; }

      const state = tournaments.get(tid);
      if (!state) { socket.emit("error", "Tournament not found. Check the code and try again."); return; }

      const res = joinTournament(state, socket.id, playerName.trim());
      if (!res.ok) { socket.emit("error", res.error); return; }

      currentTournamentId = tid;
      myTournamentName    = playerName.trim();
      socket.join(tid);
      io.to(tid).emit("tournament_state", state);
    });

    socket.on("start_tournament", () => {
      if (!currentTournamentId) return;
      const state = tournaments.get(currentTournamentId);
      if (!state) return;

      const res = startTournament(state, socket.id);
      if (!res.ok) { socket.emit("error", res.error); return; }

      // Activate first match
      const firstMatch = state.rounds[0]?.matches[0];
      if (firstMatch) {
        const roomId = activateMatch(state, firstMatch);
        if (roomId && firstMatch.p1 && firstMatch.p2) {
          const total  = countTotalMatches(state);
          const rLabel = state.rounds[0]?.label ?? '';
          io.to(firstMatch.p1.id).emit("tournament_match_start", {
            matchId: firstMatch.matchId, roomId,
            roundLabel: rLabel, matchNum: 1, totalMatches: total,
            opponentName: firstMatch.p2.name,
          });
          io.to(firstMatch.p2.id).emit("tournament_match_start", {
            matchId: firstMatch.matchId, roomId,
            roundLabel: rLabel, matchNum: 1, totalMatches: total,
            opponentName: firstMatch.p1.name,
          });
        }
      }

      io.to(currentTournamentId).emit("tournament_state", state);
    });

    /* ─────────────────────────────────────────────
       DISCONNECT
    ───────────────────────────────────────────── */
    socket.on("disconnect", () => {
      if (currentRoomId) {
        const room = rooms.get(currentRoomId);
        if (room) {
          removePlayer(room, socket.id);
          if (rooms.has(currentRoomId)) {
            io.to(currentRoomId).emit("room_state", room);
          }
        }
      }
      logger.info({ socketId: socket.id }, "Socket disconnected");
    });
  });
}
