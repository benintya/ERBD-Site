// The choices national's trackers use (from their dropdowns), shared by the page and the server.
export const EXREP_REP = ['Speaking Engagement', 'Non Speaking Engagement'];
export const EXREP_ADV = ['Exchange Advocacy', 'Non Exchange Advocacy'];
export const MEDAPP_FOCUS = ['Exchange-Based', 'Non Exchange-Based'];
export const MEDAPP_DETAIL = ['oGV', 'oGTa', 'oGTe', 'iGV', 'AFL', 'LV', 'Impact Circle', 'Global Village', 'Join AIESEC', 'LC Initiatives', 'BD Project', 'Employer Branding', 'Other'];
export const MEDAPP_TYPE = ['Press Release', 'Article', 'Blog Post', 'Radio Streaming', 'Podcast Interview', 'TV News/Show', 'Content Collaboration', 'Others'];
export const MEDAPP_PLATFORM = ['Website', 'News Portal', 'TV', 'Radio', 'Podcast Platform', 'Instagram', 'YouTube', 'TikTok', 'X', 'LinkedIn', 'Videotron', 'Newspaper', 'Magazine', 'Other'];
export const COLLAB_FOCUS = ['Exchange', 'Non Exchange'];
export const COLLAB_CATEGORY = ['Event Collaboration', 'Project Collaboration', 'Digital Collaboration', 'Strategic Support Collaboration', 'Financial Collaboration'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthLabel = (ym) => `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
/** A line of thanks for the month's leaderboard. */
/** For Collabs: a nudge toward more initiatives rather than thanks. */
export function encourageCollabs(board, target) {
  const n = board?.valid || 0, left = target ? Math.max(0, target - n) : 0;
  if (!n) return 'No initiatives with strategic alliances yet this month. Pick a partner from the Partner Database and start one together!';
  if (target && !left) return `Target reached with ${n} initiatives! 🎉 Who’s next? Every new collab grows our network, so keep reaching out.`;
  const top = board.top?.[0]?.name;
  return `${left} more initiative${left === 1 ? '' : 's'} to reach ${target}. ${top ? `Could ${top} host another one, or ` : 'Could '}a partner we haven’t worked with yet join in? Plan your next collab today!`;
}

export function affirmation(board, target, label) {
  const [a, b, c] = board?.top || [];
  if (!a) return `No valid ${label} yet this month. Be the first on the podium!`;
  if (target && board.valid >= target) return `Target reached! 🎉 Thank you ${[a, b, c].filter(Boolean).map((x) => x.name).join(', ')} and everyone. Keep it up, Makara!`;
  const lines = [`Well done, ${a.name}! Keep it up, Makara!`, `Thank you, ${a.name}, for showing up for AIESEC in UI this month!`,
    `${a.name} is leading the way 🔥 ${b ? `${b.name}${c ? ` and ${c.name}` : ''} close behind. ` : ''}Keep it up, Makara!`];
  return lines[(board.valid + (a.name.length || 0)) % lines.length];
}
