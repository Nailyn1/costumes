import {
  BroadcastProgressEventSchema,
  NotificationStatusUpdatedEventSchema,
} from "@costumes/shared";
import { io, Socket } from "socket.io-client";
import { queryClient } from "src/app/queryClient";
import { useAuthStore } from "src/stores/auth.store";

const SOCKET_URL =
  import.meta.env.VITE_SOCKET_URL || import.meta.env.VITE_API_URL;
export const socket: Socket = io(SOCKET_URL, {
  autoConnect: false,
  transports: ["websocket"],
  auth: (cb) => {
    const token = useAuthStore.getState().accessToken;
    cb({ token });
  },
});

if (useAuthStore.getState().isAuth) {
  socket.connect();
}

useAuthStore.subscribe((state, prevState) => {
  if (state.isAuth && !prevState.isAuth) {
    socket.connect();
  }

  if (!state.isAuth && prevState.isAuth) {
    socket.disconnect();
  }
});

socket.on("notification_status_updated", (payload: unknown) => {
  if (!NotificationStatusUpdatedEventSchema.safeParse(payload).success) return;
  void queryClient.invalidateQueries({ queryKey: ["notifications"] });
  void queryClient.invalidateQueries({ queryKey: ["broadcasts"] });
});

socket.on("broadcast_progress", (payload: unknown) => {
  if (!BroadcastProgressEventSchema.safeParse(payload).success) return;
  void queryClient.invalidateQueries({ queryKey: ["broadcasts"] });
  void queryClient.invalidateQueries({ queryKey: ["notifications"] });
});

socket.on("disconnect", (reason) => {
  if (import.meta.env.DEV) {
    console.warn(`[Socket] Disconnected: ${reason}`);
  }
});

socket.on("connect", () => {
  void queryClient.invalidateQueries({ queryKey: ["broadcasts"] });
  void queryClient.invalidateQueries({ queryKey: ["notifications"] });
  if (import.meta.env.DEV) {
    console.info(`[Socket] Connected with ID: ${socket.id}`);
  }
});
