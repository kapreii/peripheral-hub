/** Opens a microphone. When Windows says no, the hub looks once whether it has been allowed meanwhile (electron/sound/unblock.ts). */
export async function openMicrophone(get: () => Promise<MediaStream>, unblock?: () => Promise<boolean>): Promise<MediaStream> {
  const blocked = (e: unknown) => (e as Error).name === "NotAllowedError";
  try { return await get().catch(async (e) => { if (blocked(e) && await unblock?.().catch(() => false)) return get(); throw e; }); }
  catch (e) { throw new Error(blocked(e) ? "Windows doesn't let programs use the microphone. Turn it on in Windows Settings > Privacy & security > Microphone." : "Another program holds the microphone for itself. Close it and try again."); }
}
