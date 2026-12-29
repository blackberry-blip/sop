import { useEffect, useState } from 'react';
import { supabase } from './supabase.js';

// The code is generated on the server; this only displays it.
export function useOutletQr(outletId, displayKey = null) {
  const [qr, setQr] = useState({ code6: '', qrPayload: '', displayKey: '' });
  useEffect(() => {
    if (!outletId) {
      setQr({ code6: '', qrPayload: '', displayKey: '' });
      return undefined;
    }
    let active = true;
    const load = async () => {
      const { data } = await supabase.rpc('get_outlet_qr', { p_outlet: String(outletId), p_key: displayKey });
      if (!active) return;
      setQr(data
        ? { code6: data.code, qrPayload: `SOPQR|${outletId}|${data.code}`, displayKey: data.display_key || '' }
        : { code6: '', qrPayload: '', displayKey: '' });
    };
    load();
    const id = window.setInterval(load, 3000);
    return () => { active = false; window.clearInterval(id); };
  }, [outletId, displayKey]);
  return qr;
}
