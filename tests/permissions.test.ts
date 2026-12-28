import test from 'node:test';
import assert from 'node:assert/strict';
import { PermissionsBitField } from 'discord.js';
import {
  checkTextChannelAllowed,
  evaluateAccessLevel,
} from '../src/utils/permissions.js';

const baseConfig = { djRoleId: 'dj-role-1', restrictedChannelIds: ['music-chan'] };

test('DJ command requires DJ role or elevated perms', () => {
  const regular = {
    userId: 'u1',
    roleIds: ['member'],
    permissionsBitfield: 0n,
    voiceChannelId: 'vc-1',
  };
  const dj = {
    userId: 'u2',
    roleIds: ['dj-role-1'],
    permissionsBitfield: 0n,
    voiceChannelId: 'vc-1',
  };
  const admin = {
    userId: 'u3',
    roleIds: [],
    permissionsBitfield: PermissionsBitField.Flags.ManageGuild,
    voiceChannelId: null,
  };

  assert.equal(evaluateAccessLevel('dj', regular, baseConfig, 'vc-1').allowed, false);
  assert.equal(evaluateAccessLevel('dj', dj, baseConfig, 'vc-1').allowed, true);
  assert.equal(evaluateAccessLevel('dj', admin, baseConfig, 'vc-1').allowed, true);
});

test('voice alignment blocks users in a different voice channel', () => {
  const userInWrongVc = {
    userId: 'u1',
    roleIds: [],
    permissionsBitfield: 0n,
    voiceChannelId: 'vc-2',
  };
  assert.equal(evaluateAccessLevel('voice', userInWrongVc, { djRoleId: null }, 'vc-1').allowed, false);
  assert.equal(evaluateAccessLevel('voice', userInWrongVc, { djRoleId: null }, 'vc-2').allowed, true);
});

test('channel restrictions enforce allowed channels except for elevated members', () => {
  assert.equal(checkTextChannelAllowed('general', baseConfig, false).allowed, false);
  assert.equal(checkTextChannelAllowed('music-chan', baseConfig, false).allowed, true);
  assert.equal(checkTextChannelAllowed('general', baseConfig, true).allowed, true);
});
