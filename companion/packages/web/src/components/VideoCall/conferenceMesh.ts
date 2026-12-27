export type ConferenceParticipant = { id: string; name: string };
export type ConferenceRemoteStream = ConferenceParticipant & { stream: MediaStream };
export type ConferenceMeshSignal = {
  type: "offer" | "answer" | "ice";
  to: string;
  callId: string;
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
};
type ConferenceMeshOptions = {
  getLocalStream: () => MediaStream | null;
  getIceServers: () => RTCIceServer[];
  isCurrentCall: (callId: string) => boolean;
  sendSignal: (message: ConferenceMeshSignal) => boolean;
  onStreamsChanged: (streams: ConferenceRemoteStream[]) => void;
  onPeerConnected?: (participant: ConferenceParticipant) => void;
  onPeerLeft?: (participantId: string) => void;
  onPeerError?: (participant: ConferenceParticipant) => void;
};
type PeerRecord = {
  participant: ConferenceParticipant;
  callId: string;
  peer: RTCPeerConnection;
  stream: MediaStream | null;
  queuedIce: RTCIceCandidateInit[];
  disconnectTimer: number | null;
};
const DISCONNECT_GRACE_MS = 12_000;

export class ConferenceMesh {
  private readonly peers = new Map<string, PeerRecord>();
  constructor(private readonly options: ConferenceMeshOptions) {}
  has(participantId: string) { return this.peers.has(participantId); }
  participantIds() { return [...this.peers.keys()]; }

  async createOffer(participant: ConferenceParticipant, callId: string) {
    const record = this.createPeer(participant, callId);
    const offer = await record.peer.createOffer();
    if (!this.isLive(record)) return;
    await record.peer.setLocalDescription(offer);
    if (!this.isLive(record)) return;
    if (!this.options.sendSignal({ type: "offer", to: participant.id, callId, sdp: record.peer.localDescription || offer })) this.fail(record);
  }

  async acceptOffer(participant: ConferenceParticipant, callId: string, offer: RTCSessionDescriptionInit) {
    const record = this.createPeer(participant, callId);
    await record.peer.setRemoteDescription(offer);
    await this.flushIce(record);
    if (!this.isLive(record)) return;
    const answer = await record.peer.createAnswer();
    await record.peer.setLocalDescription(answer);
    if (!this.isLive(record)) return;
    if (!this.options.sendSignal({ type: "answer", to: participant.id, callId, sdp: record.peer.localDescription || answer })) this.fail(record);
  }

  async acceptAnswer(participantId: string, answer: RTCSessionDescriptionInit) {
    const record = this.peers.get(participantId);
    if (!record || !this.isLive(record)) return;
    await record.peer.setRemoteDescription(answer);
    await this.flushIce(record);
  }

  async addIce(participantId: string, candidate: RTCIceCandidateInit) {
    const record = this.peers.get(participantId);
    if (!record || !this.isLive(record)) return;
    if (!record.peer.remoteDescription) {
      record.queuedIce.push(candidate);
      return;
    }
    try { await record.peer.addIceCandidate(candidate); } catch { /* duplicate candidate */ }
  }

  async replaceVideoTrack(track: MediaStreamTrack | null) {
    await Promise.all([...this.peers.values()].map(async ({ peer }) => {
      const sender = peer.getSenders().find((entry) => entry.track?.kind === "video");
      if (!sender) return;
      try { await sender.replaceTrack(track); } catch { /* participant left */ }
    }));
  }

  closePeer(participantId: string) {
    const record = this.peers.get(participantId);
    if (!record) return;
    this.peers.delete(participantId);
    this.dispose(record);
    this.emitStreams();
    this.options.onPeerLeft?.(participantId);
  }

  closeAll() {
    const records = [...this.peers.values()];
    this.peers.clear();
    records.forEach((record) => this.dispose(record));
    this.emitStreams();
  }

  private createPeer(participant: ConferenceParticipant, callId: string) {
    this.closePeer(participant.id);
    const stream = this.options.getLocalStream();
    if (!stream) throw new Error("Local call media is unavailable");
    const peer = new RTCPeerConnection({ iceServers: this.options.getIceServers() });
    const record: PeerRecord = { participant, callId, peer, stream: null, queuedIce: [], disconnectTimer: null };
    this.peers.set(participant.id, record);
    stream.getTracks().forEach((track) => peer.addTrack(track, stream));
    peer.ontrack = (event) => {
      if (!this.isLive(record)) return;
      record.stream = event.streams[0] || new MediaStream([event.track]);
      event.track.onended = () => {
        if (!this.isLive(record) || record.stream?.getTracks().some((track) => track.readyState === "live")) return;
        record.stream = null;
        this.emitStreams();
      };
      this.emitStreams();
      this.options.onPeerConnected?.(record.participant);
    };
    peer.onicecandidate = (event) => {
      if (!event.candidate || !this.isLive(record)) return;
      if (!this.options.sendSignal({ type: "ice", to: participant.id, callId, candidate: event.candidate.toJSON() })) this.fail(record);
    };
    const onConnectionChange = () => {
      if (!this.isLive(record)) return;
      const connected = peer.connectionState === "connected" || peer.iceConnectionState === "connected" || peer.iceConnectionState === "completed";
      const failed = peer.connectionState === "failed" || peer.iceConnectionState === "failed";
      const disconnected = peer.connectionState === "disconnected" || peer.iceConnectionState === "disconnected";
      if (connected) {
        this.clearTimer(record);
        this.options.onPeerConnected?.(record.participant);
      } else if (failed) this.fail(record);
      else if (disconnected && record.disconnectTimer === null) {
        record.disconnectTimer = window.setTimeout(() => {
          record.disconnectTimer = null;
          if (!this.isLive(record)) return;
          const stillDisconnected = peer.connectionState === "disconnected" || peer.connectionState === "failed" || peer.iceConnectionState === "disconnected" || peer.iceConnectionState === "failed";
          if (stillDisconnected) this.fail(record);
        }, DISCONNECT_GRACE_MS);
      } else if (!disconnected) this.clearTimer(record);
    };
    peer.onconnectionstatechange = onConnectionChange;
    peer.oniceconnectionstatechange = onConnectionChange;
    return record;
  }

  private async flushIce(record: PeerRecord) {
    for (const candidate of record.queuedIce.splice(0)) {
      if (!this.isLive(record)) return;
      try { await record.peer.addIceCandidate(candidate); } catch { /* late candidate */ }
    }
  }
  private isLive(record: PeerRecord) { return this.peers.get(record.participant.id) === record && this.options.isCurrentCall(record.callId); }
  private fail(record: PeerRecord) {
    if (!this.isLive(record)) return;
    this.options.onPeerError?.(record.participant);
    this.closePeer(record.participant.id);
  }
  private clearTimer(record: PeerRecord) {
    if (record.disconnectTimer === null) return;
    window.clearTimeout(record.disconnectTimer);
    record.disconnectTimer = null;
  }
  private dispose(record: PeerRecord) {
    this.clearTimer(record);
    record.peer.ontrack = null;
    record.peer.onicecandidate = null;
    record.peer.onconnectionstatechange = null;
    record.peer.oniceconnectionstatechange = null;
    record.peer.close();
  }
  private emitStreams() {
    this.options.onStreamsChanged([...this.peers.values()].flatMap((record) => record.stream ? [{ ...record.participant, stream: record.stream }] : []));
  }
}
