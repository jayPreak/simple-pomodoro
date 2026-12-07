import fs from 'node:fs';
import path from 'node:path';
import Scripts from './Scripts';

// The UI markup is shared with the Electron app: index.html's <body> is the source of truth.
const html = fs
  .readFileSync(path.join(process.cwd(), 'index.html'), 'utf-8')
  .replace(/^[\s\S]*<body[^>]*>/i, '')
  .replace(/<\/body>[\s\S]*$/i, '')
  .replace(/<script[\s\S]*?<\/script>/gi, '');

export default function Page() {
  return (
    <>
      <div style={{ display: 'contents' }} dangerouslySetInnerHTML={{ __html: html }} />
      <Scripts />
    </>
  );
}
