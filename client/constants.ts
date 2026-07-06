// Define your funnels here. Example funnels included — replace with your own.
// step_index must be ascending in the order a visitor moves through the funnel;
// the stats API uses step 0 as the conversion baseline.

export type FunnelName = 'signup' | 'purchase'

export interface FunnelStep {
  name: string
  index: number
}

export const FUNNEL_STEPS: Record<FunnelName, FunnelStep[]> = {
  signup: [
    { name: 'landing', index: 0 },
    { name: 'pricing', index: 1 },
    { name: 'signup_start', index: 2 },
    { name: 'signup_complete', index: 3 },
  ],
  purchase: [
    { name: 'store_visit', index: 0 },
    { name: 'product_view', index: 1 },
    { name: 'add_to_cart', index: 2 },
    { name: 'checkout_start', index: 3 },
    { name: 'order_complete', index: 4 },
  ],
}

// Display labels for the dashboard
export const FUNNEL_LABELS: Record<FunnelName, string> = {
  signup: 'Signup',
  purchase: 'Purchase',
}

export const STEP_LABELS: Record<string, string> = {
  landing: 'Landing Page',
  pricing: 'Pricing Page',
  signup_start: 'Signup Started',
  signup_complete: 'Signup Complete',
  store_visit: 'Store Visit',
  product_view: 'Product View',
  add_to_cart: 'Add to Cart',
  checkout_start: 'Checkout Started',
  order_complete: 'Order Complete',
}
