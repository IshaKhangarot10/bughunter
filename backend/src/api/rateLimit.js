// In-memory sliding-window rate limit: max N requests per IP per window.
// Fine for one server instance; with several instances you'd use Redis.
export function rateLimit({ max, windowMs, message }) {
  const hits = new Map(); // ip -> [timestamps]
  return (req, res, next) => {
    const now = Date.now();
    const list = (hits.get(req.ip) || []).filter((t) => now - t < windowMs);
    if (list.length >= max) {
      const retrySec = Math.ceil((windowMs - (now - list[0])) / 1000);
      res.set('Retry-After', String(retrySec));
      return res.status(429).json({ error: 'rate_limited', message: `${message} Try again in ${Math.ceil(retrySec / 60)} min.` });
    }
    list.push(now);
    hits.set(req.ip, list);
    next();
  };
}
