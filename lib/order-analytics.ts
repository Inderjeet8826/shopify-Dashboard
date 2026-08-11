import {
  ShopifyOrderNode,
  StateAnalytics,
  AnalyticsSummary,
} from "@/types/shopify";

// Standard mapping of Indian State / UT codes and common spellings to canonical names
export const INDIAN_STATES_MAP: Record<string, string> = {
  AN: "Andaman and Nicobar Islands",
  AP: "Andhra Pradesh",
  AR: "Arunachal Pradesh",
  AS: "Assam",
  BR: "Bihar",
  CH: "Chandigarh",
  CT: "Chhattisgarh",
  CG: "Chhattisgarh",
  DN: "Dadra and Nagar Haveli and Daman and Diu",
  DD: "Daman and Diu",
  DL: "Delhi",
  GA: "Goa",
  GJ: "Gujarat",
  HR: "Haryana",
  HP: "Himachal Pradesh",
  JK: "Jammu and Kashmir",
  JH: "Jharkhand",
  KA: "Karnataka",
  KL: "Kerala",
  LA: "Ladakh",
  LD: "Lakshadweep",
  MP: "Madhya Pradesh",
  MH: "Maharashtra",
  MN: "Manipur",
  ML: "Meghalaya",
  MZ: "Mizoram",
  NL: "Nagaland",
  OR: "Odisha",
  OD: "Odisha",
  PY: "Puducherry",
  PB: "Punjab",
  RJ: "Rajasthan",
  SK: "Sikkim",
  TN: "Tamil Nadu",
  TS: "Telangana",
  TG: "Telangana",
  TR: "Tripura",
  UP: "Uttar Pradesh",
  UK: "Uttarakhand",
  UA: "Uttarakhand",
  WB: "West Bengal",
};

/**
 * Normalizes state name to standard Indian state name if possible
 */
export function normalizeIndianState(province?: string | null, provinceCode?: string | null): string {
  if (provinceCode && INDIAN_STATES_MAP[provinceCode.toUpperCase()]) {
    return INDIAN_STATES_MAP[provinceCode.toUpperCase()];
  }

  if (!province || province.trim() === "") {
    return "Unknown / Not Provided";
  }

  const cleanProvince = province.trim();
  const upper = cleanProvince.toUpperCase();

  if (INDIAN_STATES_MAP[upper]) {
    return INDIAN_STATES_MAP[upper];
  }

  // Case-insensitive match on state names
  for (const name of Object.values(INDIAN_STATES_MAP)) {
    if (name.toLowerCase() === cleanProvince.toLowerCase()) {
      return name;
    }
  }

  return cleanProvince;
}

/**
 * Calculates state-wise analytics from Shopify orders
 */
export function calculateStateAnalytics(
  orders: ShopifyOrderNode[],
  selectedProductId: string = "all"
): { summary: AnalyticsSummary; states: StateAnalytics[] } {
  const isAll = !selectedProductId || selectedProductId === "all";

  // Map to hold aggregated state data
  const stateMap: Record<
    string,
    {
      state: string;
      stateCode?: string;
      orderIds: Set<string>;
      units: number;
      revenue: number;
    }
  > = {};

  let detectedCurrency = "INR";
  const overallOrderIds = new Set<string>();
  let overallUnits = 0;
  let overallRevenue = 0;

  for (const order of orders) {
    // Skip cancelled orders
    if (order.cancelledAt) {
      continue;
    }

    const shipping = order.shippingAddress;
    const countryCode = shipping?.countryCodeV2?.toUpperCase();

    // Prioritize Indian orders, but gracefully handle missing country codes
    const isIndia = !countryCode || countryCode === "IN";
    if (!isIndia) {
      // If order is explicitly international, skip for Indian state analysis
      continue;
    }

    const stateName = normalizeIndianState(shipping?.province, shipping?.provinceCode);
    const stateCode = shipping?.provinceCode || undefined;

    // Filter relevant line items
    const relevantItems = (order.lineItems?.nodes || []).filter((item) => {
      if (isAll) return true;
      const prodId = item.variant?.product?.id;
      return prodId === selectedProductId || prodId?.endsWith(selectedProductId);
    });

    if (relevantItems.length === 0) {
      continue;
    }

    if (!stateMap[stateName]) {
      stateMap[stateName] = {
        state: stateName,
        stateCode,
        orderIds: new Set<string>(),
        units: 0,
        revenue: 0,
      };
    }

    // Mark order as present for this state
    stateMap[stateName].orderIds.add(order.id);
    overallOrderIds.add(order.id);

    // Sum units and revenue for matching items
    for (const item of relevantItems) {
      const quantity = item.quantity || 0;
      stateMap[stateName].units += quantity;
      overallUnits += quantity;

      // Calculate unit price
      const unitMoney =
        item.discountedUnitPriceSet?.shopMoney ||
        item.originalUnitPriceSet?.shopMoney ||
        order.totalPriceSet?.shopMoney;

      if (unitMoney?.currencyCode) {
        detectedCurrency = unitMoney.currencyCode;
      }

      const unitPrice = parseFloat(unitMoney?.amount || "0");
      const lineRevenue = unitPrice * quantity;

      stateMap[stateName].revenue += lineRevenue;
      overallRevenue += lineRevenue;
    }
  }

  // Convert map to array and compute percentages
  const states: StateAnalytics[] = Object.values(stateMap).map((entry) => {
    const ordersCount = entry.orderIds.size;
    const rev = Math.round(entry.revenue * 100) / 100;
    return {
      state: entry.state,
      stateCode: entry.stateCode,
      orders: ordersCount,
      units: entry.units,
      revenue: rev,
      percentageOfRevenue: overallRevenue > 0 ? (rev / overallRevenue) * 100 : 0,
      percentageOfUnits: overallUnits > 0 ? (entry.units / overallUnits) * 100 : 0,
    };
  });

  // Sort descending by orders count by default
  states.sort((a, b) => b.orders - a.orders || b.units - a.units || b.revenue - a.revenue);

  // Identify top state
  const topStateItem = states.length > 0 ? states[0] : null;

  const summary: AnalyticsSummary = {
    totalOrders: overallOrderIds.size,
    totalUnits: overallUnits,
    totalRevenue: Math.round(overallRevenue * 100) / 100,
    currency: detectedCurrency,
    topState: topStateItem ? topStateItem.state : "N/A",
    topStateUnits: topStateItem ? topStateItem.units : 0,
    topStateRevenue: topStateItem ? topStateItem.revenue : 0,
  };

  return { summary, states };
}

/**
 * Realistic Indian state mock data for UI demo / when credentials aren't set
 */
export function getSampleAnalytics(selectedProductTitle: string = "All Products") {
  const sampleStates: StateAnalytics[] = [
    { state: "Maharashtra", stateCode: "MH", orders: 245, units: 312, revenue: 145000, percentageOfRevenue: 28.5, percentageOfUnits: 27.2 },
    { state: "Delhi", stateCode: "DL", orders: 198, units: 241, revenue: 118500, percentageOfRevenue: 23.3, percentageOfUnits: 21.0 },
    { state: "Karnataka", stateCode: "KA", orders: 176, units: 203, revenue: 98200, percentageOfRevenue: 19.3, percentageOfUnits: 17.7 },
    { state: "Uttar Pradesh", stateCode: "UP", orders: 143, units: 188, revenue: 91400, percentageOfRevenue: 17.9, percentageOfUnits: 16.4 },
    { state: "Rajasthan", stateCode: "RJ", orders: 121, units: 152, revenue: 72800, percentageOfRevenue: 14.3, percentageOfUnits: 13.2 },
    { state: "Gujarat", stateCode: "GJ", orders: 98, units: 119, revenue: 61300, percentageOfRevenue: 12.0, percentageOfUnits: 10.4 },
    { state: "Tamil Nadu", stateCode: "TN", orders: 84, units: 105, revenue: 53200, percentageOfRevenue: 10.4, percentageOfUnits: 9.1 },
    { state: "Telangana", stateCode: "TS", orders: 72, units: 89, revenue: 44900, percentageOfRevenue: 8.8, percentageOfUnits: 7.8 },
    { state: "West Bengal", stateCode: "WB", orders: 58, units: 71, revenue: 35800, percentageOfRevenue: 7.0, percentageOfUnits: 6.2 },
    { state: "Haryana", stateCode: "HR", orders: 49, units: 62, revenue: 31200, percentageOfRevenue: 6.1, percentageOfUnits: 5.4 },
    { state: "Madhya Pradesh", stateCode: "MP", orders: 40, units: 51, revenue: 25400, percentageOfRevenue: 5.0, percentageOfUnits: 4.4 },
  ];

  const totalOrders = sampleStates.reduce((acc, s) => acc + s.orders, 0);
  const totalUnits = sampleStates.reduce((acc, s) => acc + s.units, 0);
  const totalRevenue = sampleStates.reduce((acc, s) => acc + s.revenue, 0);

  return {
    summary: {
      totalOrders,
      totalUnits,
      totalRevenue,
      currency: "INR",
      topState: "Maharashtra",
      topStateUnits: 312,
      topStateRevenue: 145000,
    },
    states: sampleStates,
  };
}
