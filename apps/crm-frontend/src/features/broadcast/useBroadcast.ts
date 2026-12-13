import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { broadcastService } from "./broadcast.service";

export function useBroadcast(date: string | null) {
  const client = useQueryClient();
  const refresh = () => {
    void client.invalidateQueries({ queryKey: ["broadcasts"] });
    void client.invalidateQueries({ queryKey: ["notifications"] });
  };
  const candidates = useQuery({
    queryKey: ["broadcasts", "candidates", date],
    queryFn: () => broadcastService.candidates(date!),
    enabled: date !== null,
    refetchOnWindowFocus: true,
  });
  const progress = useQuery({
    queryKey: ["broadcasts", "active", date],
    queryFn: () => broadcastService.active(date!),
    enabled: date !== null,
    refetchInterval: (query) =>
      query.state.data &&
      ["running", "paused"].includes(query.state.data.status)
        ? 5000
        : false,
  });
  const preview = useMutation({ mutationFn: broadcastService.preview });
  const create = useMutation({
    mutationFn: broadcastService.create,
    onSuccess: refresh,
  });
  const control = useMutation({
    mutationFn: ({
      id,
      action,
    }: {
      id: number;
      action: "pause" | "resume" | "stop";
    }) => broadcastService.control(id, action),
    onSuccess: refresh,
  });
  return { candidates, progress, preview, create, control };
}
