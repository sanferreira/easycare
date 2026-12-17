import { digitsOnly, maskCep } from "@/lib/masks";
import { fetchJsonOrThrow } from "@/lib/fetch-json";

export type CepAddress = {
  cep: string;
  address: string;
  neighborhood: string;
  city: string;
  state: string;
};

export function formatCepAddressLine(parts: Pick<CepAddress, "address" | "neighborhood" | "city" | "state">): string {
  const cityAndUf = [parts.city, parts.state].filter(Boolean).join("/");
  return [parts.address, parts.neighborhood, cityAndUf].filter(Boolean).join(" - ");
}

/** Consulta CEP via API própria (race + timeout no servidor). */
export async function fetchAddressByCep(cep: string): Promise<CepAddress> {
  const normalizedCep = digitsOnly(cep);
  if (normalizedCep.length !== 8) {
    throw new Error("Informe um CEP válido com 8 dígitos.");
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 8000);

  try {
    const data = await fetchJsonOrThrow<CepAddress>(
      `/api/cep/${normalizedCep}`,
      "Não foi possível consultar o CEP.",
      { signal: controller.signal },
    );
    return {
      cep: maskCep(data.cep || normalizedCep),
      address: data.address || "",
      neighborhood: data.neighborhood || "",
      city: data.city || "",
      state: data.state || "",
    };
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new Error("A consulta do CEP demorou demais. Tente de novo.");
    }
    throw error;
  } finally {
    window.clearTimeout(timeout);
  }
}
