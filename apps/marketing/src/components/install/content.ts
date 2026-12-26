// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The files /install hands out and what to do with each of them.
import { SITE } from '@/lib/site'

export type SystemId = 'mac' | 'win' | 'linux'

export interface InstallStep {
  title: string
  text: string
  /** A command for the terminal, with a button that copies it. */
  command?: string
}

export interface System {
  id: SystemId
  name: string
  /** What the download is counted under. */
  os: string
  href: string
  /** What the button downloads. */
  file: string
  /** The question that leads to the other files. */
  otherwise: string
  others: ReadonlyArray<{ label: string; href: string }>
  steps: ReadonlyArray<InstallStep>
}

/** The release workflow uploads a copy of every installer under a name without
 * a version, so this address downloads the latest one in one click and outlives
 * every release (.github/workflows/release.yml). */
const latest = (file: string) => `${SITE.repo}/releases/latest/download/${file}`

export const SYSTEMS: ReadonlyArray<System> = [
  {
    id: 'mac',
    name: 'Mac',
    os: 'macOS',
    href: latest('Pairlens-macOS-AppleSilicon.dmg'),
    file: 'A .dmg for Apple silicon.',
    otherwise: 'On an Intel Mac?',
    others: [
      {
        label: 'Get the Intel build',
        href: latest('Pairlens-macOS-Intel.dmg'),
      },
    ],
    steps: [
      {
        title: 'Open the .dmg',
        text: 'Double-click the file you just downloaded. A window opens with Pairlens next to your Applications folder.',
      },
      {
        title: 'Move it to Applications',
        text: 'Drag the Pairlens icon into the Applications folder.',
      },
      {
        title: 'Open Pairlens',
        text: 'Open Pairlens from Applications. Apple has notarized the app.',
      },
    ],
  },
  {
    id: 'win',
    name: 'Windows',
    os: 'Windows',
    href: latest('Pairlens-Windows-Setup.exe'),
    file: 'An .exe setup for Windows 10 and 11, 64-bit.',
    otherwise: 'Need the Windows Installer format?',
    others: [{ label: 'Get the .msi', href: latest('Pairlens-Windows.msi') }],
    steps: [
      {
        title: 'Run the setup',
        text: 'Double-click the file you just downloaded and pick a folder.',
      },
      {
        title: 'Check the installer',
        text: 'If Windows SmartScreen shows a warning, check that you downloaded Pairlens from this page or our official GitHub releases before continuing.',
      },
      {
        title: 'Open it from Start',
        text: 'Search for Pairlens in the Start menu. The app checks for updates automatically.',
      },
    ],
  },
  {
    id: 'linux',
    name: 'Linux',
    os: 'Linux',
    href: latest('Pairlens-Linux.AppImage'),
    file: 'A standalone AppImage for Linux.',
    otherwise: 'On Debian, Ubuntu or Fedora?',
    others: [
      { label: 'Get the .deb', href: latest('Pairlens-Linux.deb') },
      { label: 'Get the .rpm', href: latest('Pairlens-Linux.rpm') },
    ],
    steps: [
      {
        title: 'Make it executable',
        text: 'The AppImage needs no install. Mark it executable once.',
        command: 'chmod +x Pairlens-Linux.AppImage',
      },
      {
        title: 'Launch it',
        text: 'Run it like any other program.',
        command: './Pairlens-Linux.AppImage',
      },
      {
        title: 'Or install the .deb',
        text: 'On Debian or Ubuntu, apt installs the package and its dependencies.',
        command: 'sudo apt install ./Pairlens-Linux.deb',
      },
    ],
  },
]

/** The same terminal, and what changes with where it runs. */
export const PLACES = [
  {
    title: 'In your browser',
    hue: 'green',
    points: [
      'Open a live chart on your computer or phone without installing anything.',
      'Connect to 14 of the 22 supported trading venues.',
      'Protect your encrypted keys with a password, passkey or Touch ID.',
    ],
  },
  {
    title: 'In the desktop app',
    hue: 'iris',
    points: [
      'Connect to all 22 venues, including Coinbase, KuCoin and Kalshi.',
      'Store keys in your operating system’s keychain.',
      'Run bots in the background and move charts to separate windows.',
      'The app checks for updates and verifies each one before installing it.',
    ],
  },
] as const

export const SOURCE_COMMANDS = [
  `git clone ${SITE.repo}`,
  'cd trading-terminal && bun install',
  'bun run dev:desktop',
] as const
