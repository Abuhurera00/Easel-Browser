import { describe, expect, it } from 'vitest';
import { permissionKind } from './permissions';

describe('permissionKind', () => {
  it('maps media requests by type', () => {
    expect(permissionKind('media', { mediaTypes: ['video'] })).toBe('camera');
    expect(permissionKind('media', { mediaTypes: ['audio'] })).toBe('microphone');
    expect(permissionKind('media', { mediaTypes: ['audio', 'video'] })).toBe('camera-microphone');
    expect(permissionKind('media', {})).toBeNull();
  });

  it('maps the other prompted kinds and denies the rest', () => {
    expect(permissionKind('notifications')).toBe('notifications');
    expect(permissionKind('geolocation')).toBe('location');
    expect(permissionKind('midiSysex')).toBeNull();
    expect(permissionKind('openExternal')).toBeNull();
    expect(permissionKind('hid')).toBeNull();
  });
});
