// Email checks shared by the edge function and tests.

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return email.length <= 254 && EMAIL_RE.test(email);
}

/** Build a matcher over a newline-separated domain list. Subdomains of a listed domain match too. */
export function disposableMatcher(list: string): (email: string) => boolean {
  const set = new Set(list.split("\n"));
  return (email: string) => {
    const domain = email.slice(email.lastIndexOf("@") + 1).toLowerCase();
    const parts = domain.split(".");
    for (let i = 0; i < parts.length - 1; i++) {
      if (set.has(parts.slice(i).join("."))) return true;
    }
    return false;
  };
}
