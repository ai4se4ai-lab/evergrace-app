import { LOGO_CID } from "./email-logo";

/**
 * The one design every EverGrace email uses. Mail programs ignore most of
 * modern CSS, so this is tables and inline styles, and it reads well without
 * its one picture, the logo, which some programs hide. Colors are those of the light theme.
 */
export type EmailContent = {
  /** Shown beside the subject in the inbox list. */
  preview: string;
  /** A few words above the heading, such as "Announcement". */
  label?: string;
  heading: string;
  greeting?: string;
  paragraphs: string[];
  button: { label: string; url: string };
  /** Short facts in a panel, such as when the link expires. */
  details?: [string, string][];
  /** Said quietly at the end, such as what to do if this was unexpected. */
  note?: string;
  /** Only for messages people opted in to. */
  unsubscribeUrl?: string;
};

const SANS = "'Public Sans','Segoe UI',Helvetica,Arial,sans-serif";

/** For text and attribute values alike; names and announcements are typed by people. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const lines = (value: string) => escapeHtml(value).replace(/\r?\n/g, "<br>");

export function renderEmail(content: EmailContent): { text: string; html: string } {
  return { text: renderText(content), html: renderHtml(content) };
}

function renderText({ heading, greeting, paragraphs, button, details = [], note, unsubscribeUrl }: EmailContent): string {
  return [
    heading,
    ...(greeting ? [greeting] : []),
    ...paragraphs,
    `${button.label}:\n${button.url}`,
    ...(details.length ? [details.map(([term, value]) => `${term}: ${value}`).join("\n")] : []),
    ...(note ? [note] : []),
    ...(unsubscribeUrl ? [`You asked for these emails. To stop them: ${unsubscribeUrl}`] : []),
    "EverGrace. Gentle martial arts for a stronger, steadier you.",
  ].join("\n\n");
}

function renderHtml(content: EmailContent): string {
  const { preview, label, heading, greeting, paragraphs, button, details = [], note, unsubscribeUrl } = content;
  const url = escapeHtml(button.url);
  const paragraph = (value: string) =>
    `<p class="fg" style="margin:0 0 18px;font-size:18px;line-height:1.6;color:#2c2824">${lines(value)}</p>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${escapeHtml(heading)}</title>
<style>
@media (max-width:620px){.pad{padding-left:24px!important;padding-right:24px!important}.btn,.btn a{display:block!important;width:auto!important}}
@media (prefers-color-scheme:dark){.page{background:#201d1a!important}.card{background:#2b2723!important;border-color:#3d3833!important}.fg{color:#f0ebe3!important}.muted{color:#b8ac99!important}.link{color:#8fbde6!important}.panel{background:#2f3a45!important}.rule{border-color:#3d3833!important}}
</style>
</head>
<body class="page" style="margin:0;padding:0;background:#f2ece0;font-family:${SANS}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(preview)}${"&#8199;&#65279;&#847; ".repeat(40)}</div>
<table role="presentation" class="page" width="100%" cellpadding="0" cellspacing="0" style="background:#f2ece0">
<tr><td align="center" style="padding:32px 12px">
<table role="presentation" class="card" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#fbf8f2;border:1px solid #ddd4c6;border-radius:16px;overflow:hidden">
<tr><td class="pad" style="background:#1f5a92;padding:22px 40px">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td width="48" valign="middle"><img src="cid:${LOGO_CID}" alt="" width="48" height="48" style="display:block;border:0"></td>
<td style="padding-left:12px;font-size:22px;font-weight:700;color:#ffffff">EverGrace</td>
</tr></table>
</td></tr>
<tr><td class="pad" style="padding:38px 40px 34px">
${label ? `<p class="link" style="margin:0 0 8px;font-size:14px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#1f5a92">${escapeHtml(label)}</p>\n` : ""}<h1 class="fg" style="margin:0 0 20px;font-size:28px;line-height:1.25;font-weight:700;color:#2c2824">${escapeHtml(heading)}</h1>
${[...(greeting ? [greeting] : []), ...paragraphs].map(paragraph).join("\n")}
<table role="presentation" class="btn" cellpadding="0" cellspacing="0" style="margin:10px 0 28px"><tr>
<td align="center" bgcolor="#1f5a92" style="background:#1f5a92;border-radius:10px"><a href="${url}" style="display:inline-block;padding:16px 34px;font-size:18px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:10px">${escapeHtml(button.label)}</a></td>
</tr></table>
${
  details.length
    ? `<table role="presentation" class="panel" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 26px;background:#e6eef6;border-radius:10px"><tr><td style="padding:14px 20px">
${details.map(([term, value]) => `<p class="fg" style="margin:4px 0;font-size:16px;line-height:1.5;color:#2c2824"><strong>${escapeHtml(term)}:</strong> ${escapeHtml(value)}</p>`).join("\n")}
</td></tr></table>\n`
    : ""
}<p class="muted" style="margin:0;font-size:15px;line-height:1.6;color:#6b635a">Button not working? Copy this address into your browser:<br><a class="link" href="${url}" style="color:#1f5a92;word-break:break-all">${url}</a></p>
${note ? `<p class="muted rule" style="margin:24px 0 0;padding-top:20px;border-top:1px solid #ddd4c6;font-size:15px;line-height:1.6;color:#6b635a">${lines(note)}</p>\n` : ""}</td></tr>
</table>
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px"><tr>
<td class="pad muted" align="center" style="padding:22px 40px;font-size:14px;line-height:1.6;color:#6b635a"><strong>EverGrace</strong><br>Gentle martial arts for a stronger, steadier you${
    unsubscribeUrl
      ? `<br><br>You asked for these emails. <a class="link" href="${escapeHtml(unsubscribeUrl)}" style="color:#1f5a92">Stop them</a>`
      : ""
  }</td>
</tr></table>
</td></tr>
</table>
</body>
</html>`;
}
