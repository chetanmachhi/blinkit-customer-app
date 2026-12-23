import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { RiderLocation } from "../api/types";
import { queryKeys } from "../queries/keys";
import { REALTIME_EVENTS, acquireSocket, releaseSocket } from "./socket";

type RiderLocationEvent = RiderLocation & { riderId: string };

const newer = (a: RiderLocation | null, b: RiderLocation | null) =>
  !a || (b !== null && Date.parse(b.at) > Date.parse(a.at)) ? b : a;

/**
 * Live rider position for one order. Starts from the REST snapshot and is
 * updated by socket pushes; status changes refresh the order queries.
 * The server only pushes positions once the order is out for delivery.
 */
export const useOrderLiveLocation = (
  orderId: string,
  enabled: boolean,
  initial: RiderLocation | null
): RiderLocation | null => {
  const queryClient = useQueryClient();
  const [location, setLocation] = useState<RiderLocation | null>(initial);

  // A newer REST snapshot (polling) also moves the rider.
  useEffect(() => {
    setLocation((current) => newer(current, initial));
  }, [initial]);

  useEffect(() => {
    if (!enabled) return;
    const socket = acquireSocket();
    const join = () => socket.emit(REALTIME_EVENTS.TRACK_ORDER, orderId, () => undefined);
    if (socket.connected) join();
    socket.on("connect", join);

    const onLocation = ({ riderId: _riderId, ...fix }: RiderLocationEvent) => {
      setLocation((current) => newer(current, fix));
    };
    const onOrderUpdated = (event: { orderId: string }) => {
      if (event.orderId !== orderId) return;
      queryClient.invalidateQueries({ queryKey: queryKeys.order.track(orderId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.order.detail(orderId) });
    };

    socket.on(REALTIME_EVENTS.RIDER_LOCATION, onLocation);
    socket.on(REALTIME_EVENTS.ORDER_UPDATED, onOrderUpdated);
    return () => {
      socket.off("connect", join);
      socket.off(REALTIME_EVENTS.RIDER_LOCATION, onLocation);
      socket.off(REALTIME_EVENTS.ORDER_UPDATED, onOrderUpdated);
      if (socket.connected) socket.emit(REALTIME_EVENTS.UNTRACK_ORDER, orderId);
      releaseSocket();
    };
  }, [enabled, orderId, queryClient]);

  return location;
};
