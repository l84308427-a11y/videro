export interface SignalingMessage {
  type: string;
  roomId?: string;
  peerId?: string;
  fromId?: string;
  targetId?: string;
  name?: string;
  role?: "host" | "phone-cam" | "friend-screen";
  peers?: Array<{
    id: string;
    name: string;
    role: "host" | "phone-cam" | "friend-screen";
    joinedAt: string;
  }>;
  peer?: {
    id: string;
    name: string;
    role: "host" | "phone-cam" | "friend-screen";
    joinedAt: string;
  };
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
  label?: string;
  timestamp?: number;
}

export function buildWsUrl(): string {
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}/ws`;
}

export const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ],
};
