// The short videos: how `npm run promo:video` cuts the captured clips (tools/capture/shots.js)
// into Reels, Shorts and TikToks, and the 16:9 trailer. Storyboards are in tools/promo-source.mjs
// (REELS); this is the cut that follows them.
//
// A segment shows one source for `seconds`:
//   { clip: 'c_street', from: 0.5, seconds: 3, captions: [...] }   gameplay with its own sound
//   { still: 's12_extract', seconds: 3 }                           a screenshot, slowly pushed in
//   { card: true, seconds: 3 }                                     the end card: logo on Night
//   { slide: 'promo/comic/issue-01/social/part-01/slide-01.png', seconds: 2.4 }   a comic slide
// A reel's `poster` is the second its poster frame is taken from (the press page shows it before playing).
// `captions`: [text] for the whole segment, or [[text, from, to]] in seconds within it.
// Captions are lettered in the game's own 8 × 8 font at ×5, as the press kit asks; | breaks a line.

const URL = 'CPTNOPE.ITCH.IO/WALLROT';
const END = (line, seconds = 3) => ({ card: true, seconds, captions: [line], sub: URL });

export const REELS = {
  reel_trailer: { title: 'Trailer', wide: true, poster: 21, segments: [
    { clip: 'c_street', from: 0.6, seconds: 3.2, captions: ['ELEVEN YEARS|AFTER THE ROT'] },
    { clip: 'c_shotgun', from: 0, seconds: 2.2 },
    { clip: 'c_rooftops', from: 0, seconds: 2.4, captions: ['TAKE THE|HIGH GROUND'] },
    { clip: 'c_feud', from: 0, seconds: 3.4, captions: ['OR LET THEM|KILL EACH OTHER'] },
    { clip: 'c_overpass', from: 0.4, seconds: 1.5, captions: ['SEVEN ZONES'] },
    { clip: 'c_ward', from: 0.3, seconds: 1.5, captions: ['SEVEN ZONES'] },
    { clip: 'c_flamer', from: 0, seconds: 1.3, captions: ['SEVEN ZONES'] },
    { clip: 'c_abomination', from: 1.2, seconds: 2.8, captions: ['THREE BOSSES'] },
    { clip: 'c_scavenge', from: 0, seconds: 2.4, captions: ['ENDLESS RUNS'] },
    { still: 's12_extract', seconds: 2, captions: ['EXTRACT|OR GO DEEPER?'] },
    { clip: 'c_warden', from: 3, seconds: 4, captions: ['HE NEVER|LEFT HIS POST'] },
    END('PLAY FREE IN|YOUR BROWSER', 3.3),
  ] },

  reel_extract: { title: 'Extract or go deeper?', segments: [
    { still: 's12_extract', seconds: 3.4, captions: ['FLOOR CLEARED.|650 POINTS.'] },
    { clip: 'c_scavenge', from: 0, seconds: 3.8, captions: ['GO DEEPER?'] },
    { clip: 'c_deeper', from: 0, seconds: 4.3, captions: [['FLOOR 3', 0, 1.8], ['SHOULD HAVE|EXTRACTED', 1.8, 4.3]] },
    END('EXTRACT,|OR GO DEEPER?'),
  ] },

  reel_hires: { title: 'Classic vs High', poster: 3.5, segments: [
    { clip: 'c_hires', from: 0, seconds: 5, captions: [['CLASSIC', 0, 2.5], ['HIGH', 2.5, 5]] },
    { clip: 'c_street', from: 0.6, seconds: 4, captions: ['EVERY FRAME|AT 4X DETAIL'] },
    END('YOUR CALL.|SETTINGS > ART'),
  ] },

  reel_hallway: { title: 'One shotgun, one street', segments: [
    { clip: 'c_hallway', from: 0, seconds: 14.5, captions: [['ONE SHOTGUN.', 0, 3], ['ONE SHOTGUN.|ONE STREET.', 3, 14.5]] },
    END('PLAY FREE IN|YOUR BROWSER', 2.5),
  ] },

  reel_warden: { title: 'Meet the Warden', segments: [
    { clip: 'c_warden', from: 0, seconds: 2.4, captions: ['THE WALL'] },
    { clip: 'c_warden', from: 2.4, seconds: 6.4, captions: [['HE NEVER|LEFT HIS POST', 0, 3.4], ['THE WARDEN', 3.4, 6.4]] },
    END('PLAY FREE IN|YOUR BROWSER'),
  ] },

  reel_comic: { title: 'Motion comic teaser', music: 'm_title', segments: [
    ...['01', '02', '05', '06', '08', '10', '11', '13', '14'].map((n, i) => ({
      slide: `promo/comic/issue-01/social/part-01/slide-${n}.png`, seconds: i === 0 ? 2.8 : 2.2,
    })),
    { slide: 'promo/comic/issue-01/social/part-01/slide-16.png', seconds: 3 },
  ] },
};
