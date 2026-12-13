import { describe, expect, it } from 'vitest';
import { detectBrowser } from '../src/lib/install.svelte';

const UA = {
  iphoneSafari:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1',
  iphoneChrome:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/143.0 Mobile/15E148 Safari/604.1',
  iphoneInstagram:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 400.0',
  ipadDesktopMode:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15',
  androidChrome:
    'Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Mobile Safari/537.36',
  androidSamsung:
    'Mozilla/5.0 (Linux; Android 16; SM-S931B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/29.0 Chrome/138.0 Mobile Safari/537.36',
  androidFirefox: 'Mozilla/5.0 (Android 16; Mobile; rv:146.0) Gecko/146.0 Firefox/146.0',
  windowsEdge:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Safari/537.36 Edg/143.0',
  windowsFirefox: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:146.0) Gecko/20100101 Firefox/146.0',
};

describe('detectBrowser', () => {
  it('tells the iOS browsers apart', () => {
    expect(detectBrowser(UA.iphoneSafari)).toBe('ios-safari');
    expect(detectBrowser(UA.iphoneChrome)).toBe('ios-other');
    expect(detectBrowser(UA.iphoneInstagram)).toBe('in-app');
  });

  it('treats an iPad (desktop user agent, touch) as iOS and a Mac as Mac', () => {
    expect(detectBrowser(UA.ipadDesktopMode, 5)).toBe('ios-safari');
    expect(detectBrowser(UA.ipadDesktopMode, 0)).toBe('mac-safari');
  });

  it('recognises Android and desktop browsers', () => {
    expect(detectBrowser(UA.androidChrome)).toBe('android');
    expect(detectBrowser(UA.androidSamsung)).toBe('android-samsung');
    expect(detectBrowser(UA.androidFirefox)).toBe('android-firefox');
    expect(detectBrowser(UA.windowsEdge)).toBe('desktop-chromium');
    expect(detectBrowser(UA.windowsFirefox)).toBe('desktop-firefox');
    expect(detectBrowser('')).toBe('other');
  });
});
