import { DEFAULT_CONFIG } from "../config/constants.js";
// Single mutable app state, as in the original artifact.
export const state = { tasks: [], ideas: [], config: { ...DEFAULT_CONFIG }, loaded: false, canWrite: true, isEditor: false, me: null, zoom: "month", mode: "local" };
// Backend handles (Firestore-compatible db + user service), set once at boot.
export const services = { db: null, user: null, getToken: null };
