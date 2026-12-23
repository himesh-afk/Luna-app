import { supabase } from './supabase';

// Change this to your real UPI ID when collecting live Beta payments
export const LUNA_UPI_ID = 'YOUR_UPI_ID@upi';
export const LUNA_MERCHANT_NAME = 'LUNA Voice Party';

export const GOLD_PACKS = [
  {
    key: 'gold_starter_49',
    title: 'Starter Beta Pack',
    coins: 250000,
    bonusPct: 10,
    priceInr: 49,
    perks: ['Sakura Frame · 3d'],
    badge: 'BETA',
  },
  {
    key: 'gold_popular_99',
    title: 'Party Coin Pack',
    coins: 550000,
    bonusPct: 10,
    priceInr: 99,
    perks: ['Sakura Frame · 5d'],
    badge: 'POPULAR',
  },
  {
    key: 'gold_mega_199',
    title: 'Mega Party Pack',
    coins: 1200000,
    bonusPct: 15,
    priceInr: 199,
    perks: ['VIP · 3d', 'Sakura Frame · 7d'],
    badge: 'HOT',
    vipDays: 3,
  },
  {
    key: 'gold_royal_499',
    title: 'Royal Vault Pack',
    coins: 3500000,
    bonusPct: 20,
    priceInr: 499,
    perks: ['VIP · 7d', 'Neon Ride · 5d'],
    badge: 'BEST VALUE',
    vipDays: 7,
  },
  {
    key: 'gold_king_999',
    title: 'Sovereign Pack',
    coins: 8000000,
    bonusPct: 25,
    priceInr: 999,
    perks: ['VIP · 15d', 'Void Ride · 14d'],
    badge: 'VIP CHOICE',
    vipDays: 15,
  },
];

export const RED_PACKET_PACKS = [
  {
    key: 'rp_500k',
    title: '500K Lucky Rain',
    coins: 500000,
    priceInr: 49,
    coinBuyPrice: 500000,
    slots: 10,
  },
  {
    key: 'rp_1m',
    title: '1M Mega Rain',
    coins: 1000000,
    priceInr: 99,
    coinBuyPrice: 1000000,
    slots: 15,
  },
  {
    key: 'rp_5m',
    title: '5M Sovereign Rain',
    coins: 5000000,
    priceInr: 499,
    coinBuyPrice: 5000000,
    slots: 25,
  },
];

// Fixed escalating value: longer pass = cheaper per day!
export const VIP_PASSES = [
  {
    key: 'vip_7d',
    title: '7 Days VIP Pass',
    days: 7,
    priceInr: 49,
    perDay: '₹7.0/day',
    badge: 'POPULAR',
    bonusCoins: 50000,
  },
  {
    key: 'vip_30d',
    title: '30 Days VIP Pass',
    days: 30,
    priceInr: 179,
    perDay: '₹5.9/day · Save 15%',
    badge: 'SAVE 15%',
    bonusCoins: 250000,
  },
  {
    key: 'vip_45d',
    title: '45 Days VIP Pass',
    days: 45,
    priceInr: 249,
    perDay: '₹5.5/day · Save 21%',
    badge: 'BEST VALUE',
    bonusCoins: 500000,
  },
];

export const RING_CATALOG = [
  { key: 'ring_rose', name: 'Rose Ring', emoji: '🌹', cost: 5000, tier: 'Classic' },
  { key: 'ring_clover', name: 'Clover Ring', emoji: '🍀', cost: 25000, tier: 'Lucky' },
  { key: 'ring_bunny', name: "Bunny's Promise", emoji: '🐰', cost: 50000, tier: 'Premium' },
  { key: 'ring_ocean', name: "Ocean's Whisper", emoji: '🐳', cost: 50000, tier: 'Premium' },
  { key: 'ring_cat', name: 'Midnight Purr', emoji: '🐈‍⬛', cost: 50000, tier: 'Premium' },
  { key: 'ring_panda', name: 'Forever Bamboo', emoji: '🐼', cost: 50000, tier: 'Premium' },
  { key: 'ring_teddy', name: "Teddy's Heart", emoji: '🧸', cost: 75000, tier: 'Premium' },
  { key: 'ring_butterfly', name: 'Butterfly Halo', emoji: '🦋', cost: 150000, tier: 'Royal' },
  { key: 'ring_dragon', name: "Dragon's Oath", emoji: '🐉', cost: 300000, tier: 'Mythic' },
];

export function buildUpiLink(amountInr, note) {
  const params = new URLSearchParams({
    pa: LUNA_UPI_ID,
    pn: LUNA_MERCHANT_NAME,
    am: String(amountInr),
    cu: 'INR',
    tn: note || 'Luna App Pack',
  });
  return `upi://pay?${params.toString()}`;
}

export async function fetchWalletBundle(userId) {
  const [profileRes, invRes, txRes, ordersRes] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', userId).single(),
    supabase.from('user_inventory').select('*').eq('user_id', userId).gt('quantity', 0).order('updated_at', { ascending: false }),
    supabase.from('coin_transactions').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(40),
    supabase.from('payment_orders').select('*').order('created_at', { ascending: false }).limit(40),
  ]);

  return {
    profile: profileRes.data || {},
    inventory: invRes.data || [],
    transactions: txRes.data || [],
    orders: ordersRes.data || [],
  };
}

export async function claimDailyCoins() {
  const { data, error } = await supabase.rpc('luna_claim_daily_coins');
  if (error) throw error;
  return data;
}

export async function claimVipDaily() {
  const { data, error } = await supabase.rpc('luna_claim_vip_daily');
  if (error) throw error;
  return data;
}

export async function buyCoinItem(itemType, itemKey, itemName, itemEmoji, unitCost, qty = 1, metadata = {}) {
  const { data, error } = await supabase.rpc('luna_buy_coin_item', {
    p_item_type: itemType,
    p_item_key: itemKey,
    p_item_name: itemName,
    p_item_emoji: itemEmoji,
    p_unit_cost: unitCost,
    p_qty: qty,
    p_metadata: metadata,
  });
  if (error) throw error;
  return data;
}

export async function submitUpiOrder(category, packKey, packTitle, amountInr, utr, rewardPayload) {
  const { data, error } = await supabase.rpc('luna_submit_upi_order', {
    p_category: category,
    p_pack_key: packKey,
    p_pack_title: packTitle,
    p_amount_inr: amountInr,
    p_utr: utr,
    p_reward_payload: rewardPayload,
  });
  if (error) throw error;
  return data;
}

export async function resolveUpiOrder(orderId, decision) {
  const { data, error } = await supabase.rpc('luna_resolve_upi_order', {
    p_order_id: orderId,
    p_decision: decision,
  });
  if (error) throw error;
  return data;
}

export async function dropRedPacket(roomId, inventoryKey, totalCoins, slots, message) {
  const { data, error } = await supabase.rpc('luna_drop_red_packet', {
    p_room_id: roomId,
    p_inventory_key: inventoryKey || null,
    p_total_coins: totalCoins,
    p_slots: slots,
    p_message: message,
  });
  if (error) throw error;
  return data;
}

export async function claimRedPacket(packetId) {
  const { data, error } = await supabase.rpc('luna_claim_red_packet', {
    p_packet_id: packetId,
  });
  if (error) throw error;
  return data;
}

export async function sendRingProposal(roomId, targetId, ringKey, message) {
  const { data, error } = await supabase.rpc('luna_send_proposal', {
    p_room_id: roomId,
    p_target_id: targetId,
    p_ring_key: ringKey,
    p_message: message,
  });
  if (error) throw error;
  return data;
}

export async function respondRingProposal(proposalId, accept) {
  const { data, error } = await supabase.rpc('luna_respond_proposal', {
    p_proposal_id: proposalId,
    p_accept: accept,
  });
  if (error) throw error;
  return data;
}

export async function startRoomPk(roomId, durationSeconds, leftLabel, rightLabel, punishment) {
  const { data, error } = await supabase.rpc('luna_start_pk', {
    p_room_id: roomId,
    p_duration_seconds: durationSeconds,
    p_left_label: leftLabel,
    p_right_label: rightLabel,
    p_punishment: punishment,
  });
  if (error) throw error;
  return data;
}

export async function endRoomPk(pkId) {
  const { data, error } = await supabase.rpc('luna_end_pk', { p_pk_id: pkId });
  if (error) throw error;
  return data;
}
