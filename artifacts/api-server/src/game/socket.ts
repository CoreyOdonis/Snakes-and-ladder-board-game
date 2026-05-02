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

export function setupSocket(httpServer: HttpServer): void {
  const io = new Server(httpServer, {
    path: "/api/socket.io",
    cors: { origin: "*" },
  });

  io.on("connection", (socket) => {
    logger.info({ socketId: socket.id }, "Socket connected");

    let currentRoomId: string | null = null;

    socket.on("join_room", ({ roomId, playerName }: { roomId: string; playerName: string }) => {
      const id = roomId.toUpperCase().trim();
      if (!id || !playerName?.trim()) {
        socket.emit("error", "Room code and name are required.");
        return;
      }

      const room = getOrCreateRoom(id, socket.id, playerName.trim());
      const joinResult = joinRoom(room, socket.id, playerName.trim());

      if (!joinResult.ok) {
        socket.emit("error", joinResult.error);
        return;
      }

      currentRoomId = id;
      socket.join(id);
      io.to(id).emit("room_state", room);
    });

    socket.on("start_game", () => {
      if (!currentRoomId) return;
      const room = rooms.get(currentRoomId);
      if (!room) return;

      const result = startGame(room, socket.id);
      if (!result.ok) {
        socket.emit("error", result.error);
        return;
      }

      io.to(currentRoomId).emit("room_state", room);
    });

    socket.on("roll_dice", () => {
      if (!currentRoomId) return;
      const room = rooms.get(currentRoomId);
      if (!room) return;

      const result = rollDice(room, socket.id);
      if (!result.ok) {
        socket.emit("error", result.error);
        return;
      }

      io.to(currentRoomId).emit("roll_result", result.result);
      setTimeout(() => {
        io.to(currentRoomId!).emit("room_state", room);
      }, result.result?.snake || result.result?.ladder ? 900 : 0);
    });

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
