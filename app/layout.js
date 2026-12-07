export const metadata = { title: 'Pomodoro', description: 'A Pomodoro timer with live wallpapers' };
export const viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <link rel="stylesheet" href="/app/style.css" />
      </head>
      <body data-mode="pomodoro">{children}</body>
    </html>
  );
}
