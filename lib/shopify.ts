export class ShopifyConfigurationError extends Error {
  constructor(message = "Shopify credentials are not properly configured") {
    super(message);
    this.name = "ShopifyConfigurationError";
  }
}

export class ShopifyApiError extends Error {
  public errors: any[];
  public status?: number;

  constructor(message: string, errors: any[] = [], status?: number) {
    super(message);
    this.name = "ShopifyApiError";
    this.errors = errors;
    this.status = status;
  }
}

export function isShopifyConfigured(): boolean {
  const domain = process.env.SHOPIFY_STORE_DOMAIN;
  const token = process.env.SHOPIFY_ACCESS_TOKEN;
  return Boolean(domain && token && domain.trim() !== "" && token.trim() !== "");
}

export function getShopifyConfig() {
  const rawDomain = process.env.SHOPIFY_STORE_DOMAIN;
  const token = process.env.SHOPIFY_ACCESS_TOKEN;
  const apiVersion = process.env.SHOPIFY_API_VERSION || "2024-07";

  if (!rawDomain || !token || rawDomain.trim() === "" || token.trim() === "") {
    throw new ShopifyConfigurationError(
      "Missing SHOPIFY_STORE_DOMAIN or SHOPIFY_ACCESS_TOKEN in environment variables."
    );
  }

  // Sanitize domain: remove protocol and trailing slashes
  const domain = rawDomain.replace(/^https?:\/\//, "").replace(/\/+$/, "");

  return {
    domain,
    token: token.trim(),
    apiVersion: apiVersion.trim(),
    endpoint: `https://${domain}/admin/api/${apiVersion}/graphql.json`,
  };
}

export async function shopifyFetch<T>({
  query,
  variables = {},
}: {
  query: string;
  variables?: Record<string, any>;
}): Promise<T> {
  const config = getShopifyConfig();

  const response = await fetch(config.endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Shopify-Access-Token": config.token,
    },
    body: JSON.stringify({
      query,
      variables,
    }),
    cache: "no-store",
  });

  if (!response.ok) {
    let errorBody = "";
    try {
      errorBody = await response.text();
    } catch {
      // ignore
    }
    throw new ShopifyApiError(
      `Shopify Admin API HTTP error ${response.status}: ${response.statusText}`,
      [{ message: errorBody }],
      response.status
    );
  }

  const result = await response.json();

  if (result.errors && result.errors.length > 0) {
    const errorMsg = result.errors.map((e: any) => e.message).join(", ");
    throw new ShopifyApiError(`Shopify GraphQL Error: ${errorMsg}`, result.errors);
  }

  return result.data as T;
}
