import React, { useState } from 'react';
import { request } from '@osf/client/workspace/api.js';
import { useAction } from '@osf/client/workspace/UI.jsx';
import { Toast } from './kit.jsx';

export default function ExportCsv({ path, filename }) {
  const action = useAction();
  const [notice, setNotice] = useState('');
  const download = () => action.run(async () => {
    setNotice('');
    const response = await request(path, { raw: true });
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = response.headers.get('Content-Disposition')?.match(/filename="([^"/\\]+)"/i)?.[1] || filename;
    document.body.append(link);
    try { link.click(); }
    finally { link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
    setNotice(response.headers.get('X-Export-Truncated') === 'true'
      ? 'CSV downloaded. Export limited to the first 5,000 matching records. Refine the filters to download the rest.'
      : 'CSV downloaded.');
  }, '');
  return <>
    <button type="button" className="ap-btn ap-btn-primary" disabled={action.busy} onClick={download}>
      {action.busy ? 'Exporting…' : 'Export CSV'}
    </button>
    <Toast error={action.error} message={notice} />
  </>;
}
