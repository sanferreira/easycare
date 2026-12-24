export const CHRISTMAS_CLOSED_EVENT = "easycare:christmas-closed";

export const CHRISTMAS_WISH =
  "Que este Natal traga paz, saúde e um descanso merecido. Desejo coisas boas para você e para todos que vocês cuidam.";

export function isChristmasSeason(now = new Date()): boolean {
  return now.getMonth() === 11 && now.getDate() >= 24 && now.getDate() <= 26;
}

export function christmasSeenKey(now = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `easycare.natal.seen.${year}-${month}-${day}`;
}

export function wasChristmasGreetingSeen(now = new Date()): boolean {
  try {
    return localStorage.getItem(christmasSeenKey(now)) === "seen";
  } catch {
    return false;
  }
}

export function christmasGreetingPending(now = new Date()): boolean {
  return isChristmasSeason(now) && !wasChristmasGreetingSeen(now);
}

export function markChristmasGreetingSeen(now = new Date()): void {
  try {
    localStorage.setItem(christmasSeenKey(now), "seen");
  } catch {
    // ignore
  }
}

export function caduFullSrc(): string {
  return isChristmasSeason() ? "/brand/cadu-full-natal.png?v=natal4" : "/brand/cadu-full-cut.png?v=1";
}

export function caduPeekSrc(): string {
  return isChristmasSeason() ? "/brand/cadu-peek-natal.png?v=natal5" : "/brand/cadu-peek.png?v=rembg1";
}

export function caduAvatarSrc(): string {
  return isChristmasSeason() ? "/brand/cadu-avatar-natal.png?v=natal4" : "/brand/cadu-avatar-circle.png";
}
