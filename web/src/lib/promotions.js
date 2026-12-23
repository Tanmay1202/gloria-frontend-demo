import { supabase } from './supabase';

// Calls the send-promotion function. A failed call carries its real message in
// the response body, which supabase-js does not read for us.
export async function callPromotions(body) {
  const { data, error } = await supabase.functions.invoke('send-promotion', { body });
  if (!error) return data || {};
  try {
    const details = await error.context.json();
    if (details?.error) return details;
  } catch {
    // not a JSON reply; fall through to the generic message
  }
  return { error: 'Could not reach the email service. Please try again.' };
}
