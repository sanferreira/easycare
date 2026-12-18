import { storage } from "./storage";
import { FIRST_MONTH_PROMO_KEY, PROMO_RESERVATION_TTL_HOURS } from "./promo";

let started = false;
let timer: NodeJS.Timeout | null = null;
let running = false;

export function startPromoReservationWorker() {
  if (started) return;
  started = true;

  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const result = await storage.releaseExpiredPromoReservations(
        FIRST_MONTH_PROMO_KEY,
        PROMO_RESERVATION_TTL_HOURS,
      );
      if (result.released > 0) {
        console.log(`[promo-reservation] liberou ${result.released} reserva(s) com mais de ${PROMO_RESERVATION_TTL_HOURS}h`);
      }
    } catch (error) {
      console.error("[promo-reservation] falha ao liberar reservas expiradas", error);
    } finally {
      running = false;
    }
  };

  void tick();
  timer = setInterval(() => {
    void tick();
  }, 15 * 60 * 1000);
  timer.unref?.();
  console.log(`[promo-reservation] worker iniciado (TTL ${PROMO_RESERVATION_TTL_HOURS}h, intervalo 15 min)`);
}
