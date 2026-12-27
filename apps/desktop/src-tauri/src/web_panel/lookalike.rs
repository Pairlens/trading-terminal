// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
//! Addresses that pretend to be an exchange or a wallet.
//!
//! Coin talk on X, Reddit and Telegram is where fake exchange pages are
//! passed around, and the Web panel puts that talk next to the order ticket.
//! So before a page opens, its address is compared with the ones traders
//! really use. Three things make an address a fake:
//!
//! - letters that only look the same (`kraкen.com`, `b1nance.com`),
//! - one letter off in a long name (`coinbasse.com`),
//! - the real name next to a word that asks for something
//!   (`kraken-login.com`, `binance.support`).
//!
//! It is a list and three rules, on the device, with no lookups. It will miss
//! some, and it can be wrong, so the person can always open the page anyway.

use tauri::Url;

/// The name people know, and every domain that is really theirs.
const BRANDS: &[(&str, &[&str])] = &[
    (
        "Binance",
        &[
            "binance.com",
            "binance.us",
            "binance.org",
            "binance.vision",
            "binance.tr",
            "binance.th",
            "binance.info",
            "binancefuture.com",
            "binance.charity",
        ],
    ),
    ("Coinbase", &["coinbase.com", "cb.me", "base.org"]),
    ("Kraken", &["kraken.com"]),
    (
        "ByBit",
        &["bybit.com", "bybit.nl", "bybit.eu", "bybitglobal.com"],
    ),
    ("OKX", &["okx.com", "okx.cab", "okx.org"]),
    ("KuCoin", &["kucoin.com", "kucoin.eu"]),
    ("Bitget", &["bitget.com", "bitgetapps.com", "bitget.site"]),
    ("MEXC", &["mexc.com", "mexc.co", "mexc.fm"]),
    ("Bitfinex", &["bitfinex.com"]),
    ("Bitvavo", &["bitvavo.com"]),
    ("Upbit", &["upbit.com"]),
    ("Crypto.com", &["crypto.com"]),
    ("Kalshi", &["kalshi.com"]),
    ("Polymarket", &["polymarket.com"]),
    ("Alpaca", &["alpaca.markets"]),
    ("Hyperliquid", &["hyperliquid.xyz", "hyperfoundation.org"]),
    ("MetaMask", &["metamask.io"]),
    ("Phantom", &["phantom.app", "phantom.com"]),
    ("Uniswap", &["uniswap.org"]),
    ("OpenSea", &["opensea.io"]),
    ("Ledger", &["ledger.com"]),
    ("Trezor", &["trezor.io"]),
    ("DexScreener", &["dexscreener.com"]),
    ("Pairlens", &["pairlens.finance"]),
];

/// Real sites one letter away from a name above.
const NOT_A_FAKE: &[&str] = &["bitgert.com", "ledgers.com", "alpacas.com"];

/// Words a fake adds to a real name. Next to the name they mean the page wants
/// a password, a recovery phrase or a signature.
const BAIT: &[&str] = &[
    "account",
    "airdrop",
    "auth",
    "bonus",
    "claim",
    "connect",
    "gift",
    "giveaway",
    "help",
    "kyc",
    "login",
    "official",
    "promo",
    "restore",
    "reward",
    "rewards",
    "secure",
    "security",
    "signin",
    "support",
    "unlock",
    "verify",
    "verification",
    "wallet",
];

/// The address says one name and belongs to somebody else.
#[derive(Debug, PartialEq, Eq, Clone)]
pub struct Lookalike {
    /// "Kraken"
    pub brand: &'static str,
    /// "kraken.com", where the button goes.
    pub real: &'static str,
}

/// Domains people can register under two-part endings (`co.uk`, `com.br`).
fn registered(host: &str) -> &str {
    let mut dots = host.rmatch_indices('.').map(|(at, _)| at);
    let last = dots.next();
    let second = dots.next();
    let third = dots.next();
    let (Some(last), Some(second)) = (last, second) else {
        return host;
    };
    let middle = &host[second + 1..last];
    let two_part = host.len() - last - 1 == 2
        && matches!(
            middle,
            "co" | "com" | "org" | "net" | "gov" | "edu" | "ac" | "or" | "ne" | "go"
        );
    if two_part {
        third.map_or(host, |at| &host[at + 1..])
    } else {
        &host[second + 1..]
    }
}

/// The letter a character is there to look like.
fn plain(c: char) -> char {
    match c {
        '0' | 'о' | 'ο' | 'ö' | 'ó' | 'ò' | 'ô' | 'õ' | 'ø' | 'ọ' => 'o',
        '1' | 'l' | 'і' | 'ı' | 'í' | 'ì' | 'ï' | 'î' | 'ị' | 'ι' | 'ӏ' | 'ł' => 'i',
        '3' | 'е' | 'é' | 'è' | 'ê' | 'ë' | 'ė' | 'ẹ' | 'ε' => 'e',
        '4' | 'а' | 'á' | 'à' | 'â' | 'ä' | 'ã' | 'å' | 'ạ' | 'α' => 'a',
        '5' | 'ѕ' | 'ş' | 'š' | 'ś' | 'ṣ' => 's',
        'с' | 'ç' | 'ć' | 'č' | 'ċ' => 'c',
        'р' | 'ρ' => 'p',
        'х' | 'χ' => 'x',
        'у' | 'ý' | 'ÿ' | 'γ' => 'y',
        'к' | 'κ' | 'ķ' => 'k',
        'п' | 'ñ' | 'ń' | 'ņ' | 'ṇ' | 'η' => 'n',
        'т' | 'τ' | 'ţ' | 'ť' => 't',
        'ь' | 'ḅ' | 'β' => 'b',
        'м' => 'm',
        'ԁ' | 'ď' | 'ḍ' => 'd',
        'ú' | 'ù' | 'û' | 'ü' | 'ụ' | 'υ' => 'u',
        'ŕ' | 'ř' | 'г' => 'r',
        'ġ' | 'ğ' | 'ɡ' => 'g',
        'һ' | 'ḥ' => 'h',
        other => other,
    }
}

/// How a name looks at a glance: `rn` reads as `m`, `1` as `l`.
fn at_a_glance(label: &str) -> String {
    label
        .chars()
        .map(plain)
        .collect::<String>()
        .replace("rn", "m")
        .replace("vv", "w")
}

/// One letter added, changed or swapped, starting with the same letter. A
/// missing letter does not count: too many honest short names are that.
fn one_letter_off(label: &str, brand: &str) -> bool {
    let a: Vec<char> = label.chars().collect();
    let b: Vec<char> = brand.chars().collect();
    if b.len() < 6 || a == b || a.first() != b.first() {
        return false;
    }
    if a.len() == b.len() {
        let off: Vec<usize> = (0..a.len()).filter(|&i| a[i] != b[i]).collect();
        return match off.as_slice() {
            [_] => true,
            [i, j] => *j == i + 1 && a[*i] == b[*j] && a[*j] == b[*i],
            _ => false,
        };
    }
    if a.len() == b.len() + 1 {
        return (0..a.len()).any(|skip| {
            a.iter()
                .enumerate()
                .filter(|(i, _)| *i != skip)
                .map(|(_, c)| c)
                .eq(b.iter())
        });
    }
    false
}

/// Whose address this pretends to be, if it does.
pub fn check(url: &Url) -> Option<Lookalike> {
    let host = url.domain()?.trim_end_matches('.').to_ascii_lowercase();
    // `xn--...` back to the letters the person would see.
    let (shown, _) = idna::domain_to_unicode(&host);
    let ours = registered(&shown);
    if NOT_A_FAKE.contains(&ours) || BRANDS.iter().any(|(_, real)| real.contains(&ours)) {
        return None;
    }
    let name = ours.split('.').next().unwrap_or(ours);
    let words: Vec<&str> = shown.split(['.', '-']).filter(|w| !w.is_empty()).collect();
    let bait = words.iter().any(|w| BAIT.contains(w));

    BRANDS.iter().find_map(|(brand, real)| {
        let spelled = real[0].split('.').next().unwrap_or(real[0]);
        // "crypto" is a word, not a name anybody could fake.
        if spelled == "crypto" {
            return None;
        }
        let glance = at_a_glance(spelled);
        let fake = words
            .iter()
            .any(|w| *w != spelled && at_a_glance(w) == glance)
            || one_letter_off(name, spelled)
            || (bait && words.contains(&spelled))
            || BAIT
                .iter()
                .any(|b| name == format!("{spelled}{b}") || name == format!("{b}{spelled}"));
        fake.then_some(Lookalike {
            brand,
            real: real[0],
        })
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn whose(url: &str) -> Option<&'static str> {
        check(&Url::parse(url).unwrap()).map(|l| l.real)
    }

    #[test]
    fn real_addresses_open() {
        for url in [
            "https://www.kraken.com/sign-in",
            "https://support.kraken.com/hc",
            "https://accounts.binance.com/en/login",
            "https://www.okx.com/account/login",
            "https://login.coinbase.com",
            "https://x.com/search?q=%24DOGE",
            "https://www.reddit.com/r/kraken",
            "https://pump.fun/board",
            "https://coinmarketcap.com/exchanges/binance/",
        ] {
            assert_eq!(whose(url), None, "{url}");
        }
    }

    #[test]
    fn honest_neighbours_open() {
        for url in [
            "https://kraken.io",
            "https://krakend.io.example.com",
            "https://bitgert.com",
            "https://ucoin.net",
            "https://binance.statuspage.io",
            "https://www.gate.com",
            "https://crypto.com/exchange",
            "https://cryptonews.com",
            "https://phantom.land.example.org",
        ] {
            assert_eq!(whose(url), None, "{url}");
        }
    }

    #[test]
    fn letters_that_only_look_the_same() {
        assert_eq!(whose("https://b1nance.com"), Some("binance.com"));
        assert_eq!(whose("https://kraкen.com"), Some("kraken.com"));
        assert_eq!(whose("https://0kx.com"), Some("okx.com"));
        assert_eq!(whose("https://www.mеtamask.io"), Some("metamask.io"));
        assert_eq!(whose("https://phantorn.app"), Some("phantom.app"));
        assert_eq!(whose("https://okx.0kx.net/login"), Some("okx.com"));
    }

    #[test]
    fn one_letter_away() {
        assert_eq!(whose("https://coinbasse.com"), Some("coinbase.com"));
        assert_eq!(whose("https://krakem.com"), Some("kraken.com"));
        assert_eq!(whose("https://www.binnance.com"), Some("binance.com"));
        assert_eq!(whose("https://binacne.com"), Some("binance.com"));
        // Three-letter names are one letter from everything.
        assert_eq!(whose("https://okc.com"), None);
    }

    #[test]
    fn a_real_name_that_asks_for_something() {
        assert_eq!(whose("https://kraken-login.com"), Some("kraken.com"));
        assert_eq!(whose("https://binance.support"), Some("binance.com"));
        assert_eq!(
            whose("https://metamask.wallet-verify.io"),
            Some("metamask.io")
        );
        assert_eq!(whose("https://krakenlogin.net"), Some("kraken.com"));
        assert_eq!(whose("https://www-okx.secure-page.co.uk"), Some("okx.com"));
    }

    #[test]
    fn endings_of_two_parts() {
        assert_eq!(registered("www.example.co.uk"), "example.co.uk");
        assert_eq!(registered("a.b.example.com"), "example.com");
        assert_eq!(registered("x.com"), "x.com");
        assert_eq!(registered("www.x.com"), "x.com");
    }
}
