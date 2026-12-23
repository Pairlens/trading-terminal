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
        title: 'Drag it across',
        text: 'Drop Pairlens on Applications. That is the whole install.',
      },
      {
        title: 'Launch it',
        text: 'Every build is signed with our Apple Developer ID and notarized by Apple, so macOS opens it without a fuss.',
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
        title: 'Get past SmartScreen',
        text: 'Windows may warn about an unrecognized app while our builds earn their reputation. Choose "More info", then "Run anyway". Every build comes out of public CI you can read.',
      },
      {
        title: 'Open it from Start',
        text: 'From then on it keeps itself up to date.',
      },
    ],
  },
  {
    id: 'linux',
    name: 'Linux',
    os: 'Linux',
    href: latest('Pairlens-Linux.AppImage'),
    file: 'An AppImage that runs on any distribution.',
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
        text: 'It fits better into Debian and Ubuntu, and apt brings what it depends on.',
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
      'Nothing to install. It opens on a phone too.',
      'Reaches 14 of the 22 venues. The other eight refuse to talk to web pages.',
      'Your keys are encrypted on your device, behind a password, a passkey or Touch ID.',
    ],
  },
  {
    title: 'As an app',
    hue: 'iris',
    points: [
      'Reaches all 22 venues.',
      'Your keys go into the vault of your system: Keychain, Credential Manager or Secret Service. The safest place for a funded account.',
      'Bots keep running in the background, and every chart can have a window of its own.',
      'Updates itself, and checks the signature of a build before it installs it.',
    ],
  },
] as const

export const SOURCE_COMMANDS = [
  `git clone ${SITE.repo}`,
  'cd trading-terminal && bun install',
  'bun run dev:desktop',
] as const
