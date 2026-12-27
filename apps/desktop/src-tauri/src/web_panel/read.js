// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What the Web panel looks up in a page: where it is, what is on screen, when
// the post in view was written, and whether a video plays. Runs when the
// terminal asks, answers with one string, and leaves nothing in the page: no
// listener, no global, no way for the page to call back.
;(() => {
  try {
    const H = innerHeight
    const W = innerWidth
    const box = (el) => el.getBoundingClientRect()
    const inView = (r) =>
      r.width > 0 &&
      r.height > 0 &&
      r.bottom > 0 &&
      r.top < H &&
      r.right > 0 &&
      r.left < W

    let icon = ''
    let best = -1
    for (const link of document.querySelectorAll(
      'link[rel~="icon"],link[rel="apple-touch-icon"]',
    )) {
      if (!link.href || !/^https:/.test(link.href)) continue
      const size =
        parseInt(link.sizes?.value || '', 10) ||
        (/\.svg/.test(link.href) ? 64 : 16)
      // Drawn at 16 points, so 32 and 48 are the sharp ones. Bigger costs more
      // and shows the same.
      const score =
        size >= 32 && size <= 96 ? 100 - size / 10 : size > 96 ? 50 : size
      if (score > best) {
        best = score
        icon = link.href
      }
    }

    const text = []
    let letters = 0
    const wanted =
      'article,[role="article"],shreddit-post,shreddit-comment,ytd-watch-metadata,ytd-rich-item-renderer,ytd-video-renderer,h1,h2,h3,p,li,tr,a'
    let looked = 0
    for (const el of document.querySelectorAll(wanted)) {
      if (++looked > 2500 || letters > 12000) break
      const r = box(el)
      if (!inView(r) || r.height > H * 3) continue
      const words = (el.textContent || '').slice(0, 700)
      if (words.length < 3) continue
      letters += words.length
      text.push(words)
    }

    const posts = []
    for (const el of document.querySelectorAll(
      'time[datetime],faceplate-timeago[ts]',
    )) {
      if (posts.length >= 40) break
      const post =
        el.closest(
          'article,[role="article"],shreddit-post,shreddit-comment,li,tr',
        ) || el
      const r = box(post)
      if (!inView(r)) continue
      posts.push({
        at: el.getAttribute('datetime') || el.getAttribute('ts'),
        top: Math.round(r.top),
        bottom: Math.round(r.bottom),
        text: (post.textContent || '').slice(0, 400),
      })
    }

    let video = null
    for (const el of document.querySelectorAll('video')) {
      const r = box(el)
      const area = r.width * r.height
      if (el.readyState < 1 || (!el.dataset.plCorner && area < 30000)) continue
      const playing = !el.paused && !el.ended
      const size = area + (playing ? 1e9 : 0)
      if (video && size <= video.size) continue
      video = {
        size,
        playing,
        muted: el.muted || el.volume === 0,
        width: el.videoWidth,
        height: el.videoHeight,
      }
    }

    return JSON.stringify({
      href: location.href,
      title: document.title.slice(0, 300),
      icon: icon.slice(0, 2000),
      ready: document.readyState,
      height: H,
      scroll: Math.round(scrollY),
      text: text.join('\n').slice(0, 14000),
      posts,
      video,
    })
  } catch (error) {
    return JSON.stringify({
      href: location.href,
      failed: String(error).slice(0, 200),
    })
  }
})()
