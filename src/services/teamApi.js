// Browser side of the team API. Sends the owner's sign-in token; the server decides what is allowed.
export async function teamRequest(getToken, payload, fetchFn = fetch) {
  let res;
  try {
    res = await fetchFn("/api/team", {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${await getToken()}` },
      body: JSON.stringify(payload),
    });
  } catch { throw new Error("Couldn't reach the server. Check your connection and try again."); }
  const json = await res.json().catch(() => null);
  if (!json) throw new Error("The invitation service isn't available on this website.");
  if (!res.ok) throw new Error(json.error || "The request failed.");
  return json;
}
