import type { SlashCommand } from '../types/commands.js';
import { playCommand } from './music/play.js';
import { searchCommand } from './music/search.js';
import { pauseCommand } from './music/pause.js';
import { resumeCommand } from './music/resume.js';
import { skipCommand } from './music/skip.js';
import { previousCommand } from './music/previous.js';
import { stopCommand } from './music/stop.js';
import { queueCommand } from './music/queue.js';
import { nowPlayingCommand } from './music/nowplaying.js';
import { shuffleCommand } from './music/shuffle.js';
import { clearCommand } from './music/clear.js';
import { removeCommand } from './music/remove.js';
import { moveCommand } from './music/move.js';
import { loopCommand } from './music/loop.js';
import { volumeCommand } from './music/volume.js';
import { seekCommand } from './music/seek.js';
import { forwardCommand } from './music/forward.js';
import { rewindCommand } from './music/rewind.js';
import { joinCommand } from './music/join.js';
import { leaveCommand } from './music/leave.js';
import { autoplayCommand } from './music/autoplay.js';
import { lyricsCommand } from './music/lyrics.js';
import { mode247Command } from './music/mode247.js';
import { radioCommand } from './music/radio.js';
import { saveQueueCommand } from './music/savequeue.js';
import { loadQueueCommand } from './music/loadqueue.js';
import { favoriteCommand } from './library/favorite.js';
import { favoritesCommand } from './library/favorites.js';
import { historyCommand } from './library/history.js';
import { playlistCommand } from './library/playlist.js';
import { settingsCommand } from './utility/settings.js';
import { helpCommand } from './utility/help.js';
import { pingCommand } from './utility/ping.js';
import { statsCommand } from './utility/stats.js';
import { inviteCommand } from './utility/invite.js';

export const ALL_COMMANDS: SlashCommand[] = [
  playCommand,
  searchCommand,
  pauseCommand,
  resumeCommand,
  skipCommand,
  previousCommand,
  stopCommand,
  queueCommand,
  nowPlayingCommand,
  shuffleCommand,
  clearCommand,
  removeCommand,
  moveCommand,
  loopCommand,
  volumeCommand,
  seekCommand,
  forwardCommand,
  rewindCommand,
  joinCommand,
  leaveCommand,
  autoplayCommand,
  lyricsCommand,
  mode247Command,
  radioCommand,
  saveQueueCommand,
  loadQueueCommand,
  favoriteCommand,
  favoritesCommand,
  historyCommand,
  playlistCommand,
  settingsCommand,
  helpCommand,
  pingCommand,
  statsCommand,
  inviteCommand,
];

export function buildCommandMap(commands: readonly SlashCommand[] = ALL_COMMANDS): Map<string, SlashCommand> {
  const map = new Map<string, SlashCommand>();
  for (const cmd of commands) {
    map.set(cmd.data.name, cmd);
  }
  return map;
}
