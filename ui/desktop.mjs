export async function desktopRequest(action, body, signal) {
  const response = await fetch("/api/" + action, {
    method: "POST", body, signal,
    headers: {"X-Tutor-Session": document.querySelector('meta[name="app-session"]').content}
  });
  if (!response.ok) {
    const problem = await response.json().catch(() => ({}));
    throw Error(problem.message || "The desktop app could not complete this action.");
  }
  return response;
}
