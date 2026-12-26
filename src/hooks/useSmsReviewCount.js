import api from '../api/client';
import { useData } from '../context/DataContext';
import { useApiResource } from './useApiResource';
import { OPEN_ORDER_STATES } from '../utils/orders';
import { windowDateFrom } from '../utils/smsReview';

const TO_REVIEW_STATUSES = ['pending', 'parsed', 'failed'];

// Same window as /sms/review?since=30, so the count matches what that page
// shows. Older never-parsed SMS (backfills) would otherwise pin it at 99+.
export const SMS_REVIEW_WINDOW = '30';

function count(extra = {}) {
  const params = new URLSearchParams({ page_size: '1', date_from: windowDateFrom(SMS_REVIEW_WINDOW) });
  for (const [key, values] of Object.entries(extra)) for (const v of values) params.append(key, v);
  return api.getMessages(params).then((page) => page.count);
}

/**
 * Payments waiting for review in the last 30 days (dashboard nudge, mobile nav
 * badge). An order only adds details to a payment, so it is not counted: the
 * totals are complete without it.
 */
export function useSmsReviewCount() {
  const { dataVersion } = useData();
  const { data } = useApiResource(async () => {
    // The API has no filter for "no order", so the orders are taken off.
    const [all, orders] = await Promise.all([
      count({ status: TO_REVIEW_STATUSES }),
      count({ status: TO_REVIEW_STATUSES, order_state: OPEN_ORDER_STATES }),
    ]);
    return all - orders;
  }, [dataVersion ?? 0]);
  return data ?? 0;
}
