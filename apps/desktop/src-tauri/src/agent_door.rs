// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
//! The door an AI agent of the user's comes in by.
//!
//! Claude Code, Codex and the like speak MCP, which is JSON over HTTP. This
//! file is the HTTP: it listens on this machine, decides who may come in, hands
//! the message to a terminal window and sends back what the window answers. What
//! a message means, which tools there are and what an agent may do is the
//! frontend's: see `apps/terminal/src/lib/agents/`.
//!
//! What this file promises, because a local port is reachable by every page
//! the user has open and every program on the machine:
//!
//! - It is closed until somebody connects an agent, and it binds 127.0.0.1 and
//!   nothing else.
//! - No web page gets in. A browser puts an `Origin` on every POST, and a
//!   request with one is refused, whatever it says. A page that points its own
//!   name at 127.0.0.1 sends that name as the `Host`, and is refused for that.
//! - Only `POST /mcp` with the token of a connected agent reaches a window. The
//!   app keeps the SHA-256 of a token and never the token, and the token is
//!   checked before the message is read.
//! - Nothing a request carries is written to a log.
//!
//! A panic would take the whole app down in a release build, so nothing here
//! unwraps what came from outside.
use std::collections::BTreeMap;
use std::io::{ErrorKind, Read, Write};
use std::net::{Ipv4Addr, SocketAddr, TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc::{self, RecvTimeoutError, Sender};
use std::sync::{Arc, LazyLock, Mutex, MutexGuard};
use std::time::{Duration, Instant};

use base64::Engine;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tauri::ipc::Channel;
use tauri::Window;

const PATH: &str = "/mcp";
/// The port to try first. Written into the agent's own settings, so once it is
/// chosen it is asked for by number and never moved.
const FIRST_PORT: u16 = 47630;
const PORTS_TO_TRY: u16 = 10;
/// How long a connection has to say what it wants.
const READ_TIMEOUT: Duration = Duration::from_secs(10);
/// How long a window has. An order waits for a person, and says "still waiting"
/// well before this (`lib/agents/orders.ts`).
const ANSWER_TIMEOUT: Duration = Duration::from_secs(110);
/// How often a request that waits looks whether somebody is still there.
const LOOK_UP: Duration = Duration::from_millis(400);
const MAX_HEAD_BYTES: usize = 16 * 1024;
const MAX_BODY_BYTES: usize = 1024 * 1024;
/// Requests served at once, all agents together.
const MAX_CONNECTIONS: usize = 24;

/// An agent somebody connected, as the settings know it.
#[derive(Clone, Deserialize)]
pub struct Agent {
    id: String,
    /// SHA-256 of its token, in hex.
    hash: String,
}

/// What a window is told.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum News {
    /// Answer this.
    Call(Call),
    /// Never mind: whoever asked this has hung up, which is how an MCP client
    /// calls something off.
    Gone { id: u64 },
}

/// One message, on its way to a window.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Call {
    id: u64,
    agent: String,
    /// The headers the protocol checks against the message.
    version: Option<String>,
    method: Option<String>,
    name: Option<String>,
    body: String,
}

/// What a window said. Without a body there is nothing to say, which is how a
/// notification is answered.
struct Answer {
    status: u16,
    body: Option<String>,
}

#[derive(Serialize)]
pub struct Token {
    token: String,
    hash: String,
}

type Tell = Box<dyn Fn(News) -> bool + Send>;

struct Attending {
    label: String,
    /// False when the window is gone.
    send: Tell,
}

struct Waiting {
    label: String,
    answer: Sender<Answer>,
}

struct Listening {
    port: u16,
    closed: Arc<AtomicBool>,
}

#[derive(Default)]
struct Door {
    listening: Mutex<Option<Listening>>,
    agents: Mutex<Vec<Agent>>,
    /// The windows that answer. The one used last stands last, and is asked.
    windows: Mutex<Vec<Attending>>,
    waiting: Mutex<BTreeMap<u64, Waiting>>,
    last_id: AtomicU64,
}

static DOOR: LazyLock<Arc<Door>> = LazyLock::new(Arc::default);

/// A panic while holding one of these leaves nothing half-written.
fn held<T>(lock: &Mutex<T>) -> MutexGuard<'_, T> {
    lock.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

/// Open the door, or tell an open one who may come in now. Answers with the
/// port. `port` is the one the agents were told; without it a free one is
/// picked. Fails with `port_in_use` when another program has it.
#[tauri::command]
pub fn agent_door_open(port: Option<u16>, agents: Vec<Agent>) -> Result<u16, String> {
    DOOR.open(port, agents, ANSWER_TIMEOUT)
}

#[tauri::command]
pub fn agent_door_close() {
    DOOR.close();
}

/// This window answers from now on, until it is closed or asks again.
#[tauri::command]
pub fn agent_door_attend(window: Window, news: Channel<News>) {
    DOOR.attend(window.label(), Box::new(move |it| news.send(it).is_ok()));
}

#[tauri::command]
pub fn agent_door_answer(id: u64, status: u16, body: Option<String>) {
    DOOR.answer(id, Answer { status, body });
}

/// A new token and what to keep of it. Made here and not in the webview so that
/// it comes from the same place as every other secret of the app.
#[tauri::command]
pub fn agent_door_token() -> Result<Token, String> {
    let mut bytes = [0u8; 32];
    getrandom::getrandom(&mut bytes).map_err(|e| e.to_string())?;
    let token = format!(
        "pairlens_{}",
        base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(bytes)
    );
    let hash = hash_of(&token);
    Ok(Token { token, hash })
}

/// The window somebody is looking at is the one an agent should work in.
pub fn window_focused(label: &str) {
    DOOR.focused(label);
}

pub fn window_gone(label: &str) {
    DOOR.gone(label);
}

impl Door {
    fn open(
        self: &Arc<Self>,
        port: Option<u16>,
        agents: Vec<Agent>,
        patience: Duration,
    ) -> Result<u16, String> {
        *held(&self.agents) = agents;
        let mut listening = held(&self.listening);
        if let Some(now) = listening.as_ref() {
            if port.is_none_or(|wanted| wanted == now.port) {
                return Ok(now.port);
            }
        }
        // The new one first: a port that is taken must not cost the open door.
        let listener = bind(port)?;
        let port = listener.local_addr().map_err(|e| e.to_string())?.port();
        if let Some(before) = listening.take() {
            before.shut();
        }
        let closed = Arc::new(AtomicBool::new(false));
        let (door, stop) = (self.clone(), closed.clone());
        // `thread::spawn` panics when the machine has no thread left to give.
        std::thread::Builder::new()
            .spawn(move || door.accept(listener, port, stop, patience))
            .map_err(|e| e.to_string())?;
        *listening = Some(Listening { port, closed });
        Ok(port)
    }

    fn close(&self) {
        if let Some(listening) = held(&self.listening).take() {
            listening.shut();
        }
        held(&self.agents).clear();
        // Whoever is still waiting hears that nobody is there.
        held(&self.waiting).clear();
    }

    fn attend(&self, label: &str, send: Tell) {
        // A window that loads again starts over: what it was working on is lost.
        self.gone(label);
        held(&self.windows).push(Attending {
            label: label.to_string(),
            send,
        });
    }

    fn focused(&self, label: &str) {
        let mut windows = held(&self.windows);
        if let Some(at) = windows.iter().position(|w| w.label == label) {
            let window = windows.remove(at);
            windows.push(window);
        }
    }

    fn gone(&self, label: &str) {
        held(&self.windows).retain(|w| w.label != label);
        held(&self.waiting).retain(|_, w| w.label != label);
    }

    fn answer(&self, id: u64, answer: Answer) {
        if let Some(waiting) = held(&self.waiting).remove(&id) {
            let _ = waiting.answer.send(answer);
        }
    }

    fn accept(
        self: Arc<Self>,
        listener: TcpListener,
        port: u16,
        closed: Arc<AtomicBool>,
        patience: Duration,
    ) {
        let open = Arc::new(());
        loop {
            let accepted = listener.accept();
            if closed.load(Ordering::SeqCst) {
                return;
            }
            let Ok((stream, peer)) = accepted else {
                // Out of file handles, most likely. Not a reason to spin.
                std::thread::sleep(Duration::from_millis(200));
                continue;
            };
            if !peer.ip().is_loopback() || Arc::strong_count(&open) > MAX_CONNECTIONS {
                continue;
            }
            let (door, seat) = (self.clone(), open.clone());
            // Without a thread the connection is dropped, and the agent asks
            // again.
            let _ = std::thread::Builder::new().spawn(move || {
                door.serve(stream, port, patience);
                drop(seat);
            });
        }
    }

    fn serve(&self, mut stream: TcpStream, port: u16, patience: Duration) {
        let _ = stream.set_read_timeout(Some(READ_TIMEOUT));
        let _ = stream.set_write_timeout(Some(READ_TIMEOUT));
        let Some((head, begun)) = read_head(&mut stream) else {
            return;
        };
        let request = {
            let agents = held(&self.agents);
            judge(&head, port, &agents)
        };
        let answer = match request {
            Err(refusal) => refusal,
            Ok(request) => match read_body(&mut stream, begun, request.length) {
                Some(body) => match self.ask(request, body, patience, &stream) {
                    Some(answer) => answer,
                    None => return,
                },
                None => refuse(400, "The message is not what its length says."),
            },
        };
        respond(&mut stream, &answer);
    }

    /// Hand a message to the window used last, and wait for what it says.
    /// None when whoever asked did not wait for it.
    fn ask(
        &self,
        request: Request,
        body: String,
        patience: Duration,
        stream: &TcpStream,
    ) -> Option<Answer> {
        let id = self.last_id.fetch_add(1, Ordering::SeqCst) + 1;
        let (sender, receiver) = mpsc::channel();
        let call = Call {
            id,
            agent: request.agent,
            version: request.version,
            method: request.method,
            name: request.name,
            body,
        };
        if !self.hand_over(call, sender) {
            return Some(refuse(503, "No Pairlens window is open."));
        }
        let deadline = Instant::now() + patience;
        loop {
            match receiver.recv_timeout(LOOK_UP) {
                Ok(answer) => return Some(answer),
                // The window was closed or loaded again, or the door was shut.
                Err(RecvTimeoutError::Disconnected) => {
                    return Some(refuse(503, "The Pairlens window went away. Try again."))
                }
                Err(RecvTimeoutError::Timeout) if hung_up(stream) => {
                    self.call_off(id);
                    return None;
                }
                Err(RecvTimeoutError::Timeout) if Instant::now() > deadline => {
                    self.call_off(id);
                    return Some(refuse(504, "Pairlens took too long to answer."));
                }
                Err(RecvTimeoutError::Timeout) => {}
            }
        }
    }

    fn call_off(&self, id: u64) {
        let Some(waiting) = held(&self.waiting).remove(&id) else {
            return;
        };
        let windows = held(&self.windows);
        if let Some(window) = windows.iter().find(|w| w.label == waiting.label) {
            (window.send)(News::Gone { id });
        }
    }

    fn hand_over(&self, call: Call, answer: Sender<Answer>) -> bool {
        let mut windows = held(&self.windows);
        while let Some(window) = windows.last() {
            held(&self.waiting).insert(
                call.id,
                Waiting {
                    label: window.label.clone(),
                    answer: answer.clone(),
                },
            );
            if (window.send)(News::Call(call.clone())) {
                return true;
            }
            held(&self.waiting).remove(&call.id);
            windows.pop();
        }
        false
    }
}

impl Listening {
    /// `accept` waits without looking up, so closing knocks once.
    fn shut(&self) {
        self.closed.store(true, Ordering::SeqCst);
        let door = SocketAddr::from((Ipv4Addr::LOCALHOST, self.port));
        let _ = TcpStream::connect_timeout(&door, Duration::from_millis(500));
    }
}

fn bind(port: Option<u16>) -> Result<TcpListener, String> {
    let ports = match port {
        Some(port) => port..=port,
        None => FIRST_PORT..=FIRST_PORT + PORTS_TO_TRY - 1,
    };
    let mut trouble = String::from("port_in_use");
    for port in ports {
        match TcpListener::bind(SocketAddr::from((Ipv4Addr::LOCALHOST, port))) {
            Ok(listener) => return Ok(listener),
            Err(e) if e.kind() == ErrorKind::AddrInUse => {}
            Err(e) => trouble = e.to_string(),
        }
    }
    Err(trouble)
}

/// Whether the other side closed the connection. It has said all it had to say,
/// so there is nothing to read but the end.
fn hung_up(stream: &TcpStream) -> bool {
    if stream.set_nonblocking(true).is_err() {
        return true;
    }
    let gone = match stream.peek(&mut [0u8; 1]) {
        Ok(read) => read == 0,
        Err(e) => e.kind() != ErrorKind::WouldBlock,
    };
    let _ = stream.set_nonblocking(false);
    gone
}

/// The request line and headers, and what came of the message with them.
fn read_head(stream: &mut TcpStream) -> Option<(String, Vec<u8>)> {
    let deadline = Instant::now() + READ_TIMEOUT;
    let mut buffer = Vec::with_capacity(2048);
    let mut chunk = [0u8; 2048];
    loop {
        let read = match stream.read(&mut chunk) {
            Ok(0) | Err(_) => return None,
            Ok(n) => n,
        };
        buffer.extend_from_slice(&chunk[..read]);
        if let Some(end) = buffer.windows(4).position(|w| w == b"\r\n\r\n") {
            let body = buffer.split_off(end + 4);
            buffer.truncate(end);
            return String::from_utf8(buffer).ok().map(|head| (head, body));
        }
        if buffer.len() > MAX_HEAD_BYTES || Instant::now() > deadline {
            return None;
        }
    }
}

fn read_body(stream: &mut TcpStream, mut body: Vec<u8>, length: usize) -> Option<String> {
    let deadline = Instant::now() + READ_TIMEOUT;
    let mut chunk = [0u8; 16 * 1024];
    while body.len() < length {
        match stream.read(&mut chunk) {
            Ok(0) | Err(_) => return None,
            Ok(n) => body.extend_from_slice(&chunk[..n]),
        }
        if Instant::now() > deadline {
            return None;
        }
    }
    body.truncate(length);
    String::from_utf8(body).ok()
}

/// A request that may come in, without its message.
#[derive(Debug, PartialEq)]
struct Request {
    agent: String,
    version: Option<String>,
    method: Option<String>,
    name: Option<String>,
    length: usize,
}

fn judge(head: &str, port: u16, agents: &[Agent]) -> Result<Request, Answer> {
    let mut lines = head.split("\r\n");
    let mut request = lines.next().unwrap_or("").split(' ');
    let (method, target) = (request.next().unwrap_or(""), request.next().unwrap_or(""));
    let headers: Vec<(&str, &str)> = lines
        .filter_map(|line| line.split_once(':'))
        .map(|(name, value)| (name, value.trim()))
        .collect();
    let all = |wanted: &str| -> Vec<&str> {
        headers
            .iter()
            .filter(|(name, _)| name.eq_ignore_ascii_case(wanted))
            .map(|(_, value)| *value)
            .collect()
    };
    // Said twice counts as not said: nobody honest does it.
    let one = |wanted: &str| match all(wanted).as_slice() {
        [value] => Some(*value),
        _ => None,
    };

    let here = [format!("127.0.0.1:{port}"), format!("localhost:{port}")];
    if !one("host").is_some_and(|host| here.iter().any(|h| h.eq_ignore_ascii_case(host))) {
        return Err(refuse(403, "Pairlens only answers this computer."));
    }
    if !all("origin").is_empty() {
        return Err(refuse(403, "Web pages cannot use this address."));
    }
    if target.split('?').next() != Some(PATH) {
        return Err(refuse(404, "Pairlens answers at /mcp."));
    }
    if method != "POST" {
        return Err(refuse(405, "Use POST."));
    }
    let Some(agent) = one("authorization")
        .and_then(bearer)
        .and_then(|token| agent_of(token, agents))
    else {
        return Err(refuse(
            401,
            "This agent is not connected. Connect it in Pairlens under Settings, Agents.",
        ));
    };
    let json = one("content-type")
        .and_then(|kind| kind.split(';').next())
        .is_some_and(|kind| kind.trim().eq_ignore_ascii_case("application/json"));
    if !json {
        return Err(refuse(415, "Send application/json."));
    }
    let Some(length) = one("content-length").and_then(|n| n.parse::<usize>().ok()) else {
        return Err(refuse(411, "Say how long the message is."));
    };
    if length > MAX_BODY_BYTES {
        return Err(refuse(413, "The message is too long."));
    }
    let said = |name: &str| one(name).map(str::to_string);
    Ok(Request {
        agent,
        version: said("mcp-protocol-version"),
        method: said("mcp-method"),
        name: said("mcp-name"),
        length,
    })
}

fn bearer(value: &str) -> Option<&str> {
    let (scheme, token) = value.split_once(' ')?;
    scheme
        .eq_ignore_ascii_case("bearer")
        .then_some(token.trim())
}

/// Every agent is compared, and each one to the end.
fn agent_of(token: &str, agents: &[Agent]) -> Option<String> {
    let hash = hash_of(token);
    let mut found = None;
    for agent in agents {
        if same(&agent.hash, &hash) {
            found = Some(agent.id.clone());
        }
    }
    found
}

fn hash_of(token: &str) -> String {
    use std::fmt::Write;
    let digest = Sha256::digest(token.as_bytes());
    digest.iter().fold(String::with_capacity(64), |mut hex, b| {
        let _ = write!(hex, "{b:02x}");
        hex
    })
}

/// Compare without stopping at the first difference.
fn same(a: &str, b: &str) -> bool {
    a.len() == b.len()
        && a.bytes()
            .zip(b.bytes())
            .fold(0u8, |diff, (x, y)| diff | (x ^ y))
            == 0
}

/// A refusal in the shape an MCP client reads: a JSON-RPC error that belongs to
/// no message, because the message was not read.
fn refuse(status: u16, why: &str) -> Answer {
    let body = serde_json::json!({
        "jsonrpc": "2.0",
        "error": { "code": -32000, "message": why },
    });
    Answer {
        status,
        body: Some(body.to_string()),
    }
}

fn respond(stream: &mut TcpStream, answer: &Answer) {
    let reason = match answer.status {
        200 => "OK",
        202 => "Accepted",
        400 => "Bad Request",
        401 => "Unauthorized",
        403 => "Forbidden",
        404 => "Not Found",
        405 => "Method Not Allowed",
        411 => "Length Required",
        413 => "Content Too Large",
        415 => "Unsupported Media Type",
        429 => "Too Many Requests",
        503 => "Service Unavailable",
        504 => "Gateway Timeout",
        _ => "Error",
    };
    let more = match answer.status {
        401 => "WWW-Authenticate: Bearer realm=\"Pairlens\"\r\n",
        405 => "Allow: POST\r\n",
        _ => "",
    };
    let body = answer.body.as_deref().unwrap_or("");
    let kind = if body.is_empty() {
        ""
    } else {
        "Content-Type: application/json\r\n"
    };
    let head = format!(
        "HTTP/1.1 {} {reason}\r\n{kind}{more}\
Content-Length: {}\r\n\
Cache-Control: no-store\r\n\
X-Content-Type-Options: nosniff\r\n\
Connection: close\r\n\r\n",
        answer.status,
        body.len()
    );
    let _ = stream.write_all(head.as_bytes());
    let _ = stream.write_all(body.as_bytes());
    let _ = stream.flush();
}

#[cfg(test)]
mod tests {
    use super::*;

    const TOKEN: &str = "pairlens_abc";

    fn agents() -> Vec<Agent> {
        vec![
            Agent {
                id: "claude".into(),
                hash: hash_of(TOKEN),
            },
            Agent {
                id: "codex".into(),
                hash: hash_of("pairlens_other"),
            },
        ]
    }

    /// A free port, so that tests can run side by side and beside the app.
    fn free_port() -> u16 {
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        listener.local_addr().unwrap().port()
    }

    fn open_door(patience: Duration) -> (Arc<Door>, u16) {
        let door = Arc::new(Door::default());
        let port = door.open(Some(free_port()), agents(), patience).unwrap();
        (door, port)
    }

    /// A window that answers every message with what it was told.
    fn echoing(door: &Arc<Door>, label: &str) {
        let (its_door, name) = (door.clone(), label.to_string());
        door.attend(
            label,
            Box::new(move |news| {
                if let News::Call(call) = news {
                    let (door, name) = (its_door.clone(), name.clone());
                    std::thread::spawn(move || {
                        let body = format!("{name}|{}|{}", call.agent, call.body);
                        door.answer(
                            call.id,
                            Answer {
                                status: 200,
                                body: Some(body),
                            },
                        );
                    });
                }
                true
            }),
        );
    }

    fn head_with(port: u16, token: &str, length: usize) -> String {
        format!(
            "POST /mcp HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n\
Authorization: Bearer {token}\r\nContent-Type: application/json\r\n\
MCP-Protocol-Version: 2026-07-28\r\nMcp-Method: tools/list\r\n\
Content-Length: {length}"
        )
    }

    fn post(port: u16, token: &str, body: &str) -> String {
        let mut stream = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).unwrap();
        write!(
            stream,
            "{}\r\n\r\n{body}",
            head_with(port, token, body.len())
        )
        .unwrap();
        let mut out = String::new();
        stream.read_to_string(&mut out).unwrap();
        out
    }

    #[test]
    fn only_a_connected_agent_on_this_machine_comes_in() {
        let good = head_with(4000, TOKEN, 2);
        assert_eq!(
            judge(&good, 4000, &agents()).ok(),
            Some(Request {
                agent: "claude".into(),
                version: Some("2026-07-28".into()),
                method: Some("tools/list".into()),
                name: None,
                length: 2,
            })
        );
        assert!(judge(
            &good.replace("127.0.0.1:4000", "localhost:4000"),
            4000,
            &agents()
        )
        .is_ok());

        let refused = [
            (good.replace("127.0.0.1:4000", "evil.example:4000"), 403),
            (good.replace("127.0.0.1:4000", "127.0.0.1:4001"), 403),
            (good.replace("Host: 127.0.0.1:4000\r\n", ""), 403),
            (format!("{good}\r\nHost: 127.0.0.1:4000"), 403),
            (format!("{good}\r\nOrigin: https://evil.example"), 403),
            (format!("{good}\r\nOrigin: http://127.0.0.1:4000"), 403),
            (format!("{good}\r\norigin: null"), 403),
            (good.replace("/mcp", "/"), 404),
            (good.replace("POST", "GET"), 405),
            (good.replace("POST", "OPTIONS"), 405),
            (good.replace(TOKEN, "pairlens_abd"), 401),
            (good.replace(TOKEN, ""), 401),
            (good.replace("Bearer", "Basic"), 401),
            (good.replace("Authorization", "X-Authorization"), 401),
            (format!("{good}\r\nAuthorization: Bearer {TOKEN}"), 401),
            (good.replace("application/json", "text/plain"), 415),
            (good.replace("Content-Length: 2", "X: 2"), 411),
            (good.replace("Length: 2", "Length: -2"), 411),
            (good.replace("Length: 2", "Length: 9999999"), 413),
            (String::new(), 403),
        ];
        for (head, status) in refused {
            let answer = judge(&head, 4000, &agents()).expect_err(&head);
            assert_eq!(answer.status, status, "{head}");
        }
        assert_eq!(judge(&good, 4000, &[]).unwrap_err().status, 401);
    }

    #[test]
    fn the_token_itself_is_never_kept() {
        let made = agent_door_token().unwrap();
        assert!(made.token.starts_with("pairlens_") && made.token.len() > 50);
        assert_eq!(made.hash, hash_of(&made.token));
        assert_eq!(made.hash.len(), 64);
        assert_ne!(made.token, agent_door_token().unwrap().token);
        // The one everybody can look up.
        assert_eq!(
            hash_of("abc"),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
    }

    #[test]
    fn the_window_used_last_answers() {
        let (door, port) = open_door(Duration::from_secs(5));
        assert!(post(port, TOKEN, "{}").starts_with("HTTP/1.1 503"));

        echoing(&door, "main");
        echoing(&door, "terminal-2");
        assert!(post(port, TOKEN, "hi").ends_with("terminal-2|claude|hi"));
        door.focused("main");
        assert!(post(port, "pairlens_other", "hi").ends_with("main|codex|hi"));
        door.gone("main");
        assert!(post(port, TOKEN, "hi").ends_with("terminal-2|claude|hi"));

        // One that cannot be told any more is passed over.
        door.attend("terminal-3", Box::new(|_| false));
        let answer = post(port, TOKEN, "é");
        assert!(answer.ends_with("terminal-2|claude|é"));
        assert!(answer.contains("Content-Type: application/json\r\n"));
        assert!(answer.contains("Cache-Control: no-store\r\n"));
        door.close();
    }

    #[test]
    fn a_window_that_loads_again_gives_up_what_it_had() {
        let (door, port) = open_door(Duration::from_secs(20));
        door.attend("main", Box::new(|_| true));
        let asking = std::thread::spawn(move || post(port, TOKEN, "{}"));
        while held(&door.waiting).is_empty() {
            std::thread::sleep(Duration::from_millis(10));
        }
        echoing(&door, "main");
        assert!(asking.join().unwrap().starts_with("HTTP/1.1 503"));
        assert!(post(port, TOKEN, "again").ends_with("main|claude|again"));
        door.close();
    }

    #[test]
    fn hanging_up_calls_it_off_and_nobody_waits_forever() {
        let (door, port) = open_door(Duration::from_millis(900));
        let (told, heard) = mpsc::channel();
        door.attend("main", Box::new(move |news| told.send(news).is_ok()));

        let mut stream = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).unwrap();
        write!(stream, "{}\r\n\r\n{{}}", head_with(port, TOKEN, 2)).unwrap();
        let Ok(News::Call(call)) = heard.recv_timeout(Duration::from_secs(5)) else {
            panic!("the window was not asked");
        };
        drop(stream);
        assert_eq!(
            heard.recv_timeout(Duration::from_secs(5)),
            Ok(News::Gone { id: call.id })
        );
        assert!(held(&door.waiting).is_empty());

        assert!(post(port, TOKEN, "{}").starts_with("HTTP/1.1 504"));
        assert!(held(&door.waiting).is_empty());
        door.close();
    }

    #[test]
    fn a_closed_door_is_closed_and_a_removed_agent_is_out_at_once() {
        let (door, port) = open_door(Duration::from_secs(5));
        echoing(&door, "main");
        assert!(post(port, TOKEN, "hi").starts_with("HTTP/1.1 200"));

        let left = agents().split_off(1);
        assert_eq!(door.open(None, left, ANSWER_TIMEOUT), Ok(port));
        assert!(post(port, TOKEN, "hi").starts_with("HTTP/1.1 401"));
        assert!(post(port, "pairlens_other", "hi").starts_with("HTTP/1.1 200"));

        let taken = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        let busy = taken.local_addr().unwrap().port();
        assert_eq!(
            door.open(Some(busy), agents(), ANSWER_TIMEOUT),
            Err("port_in_use".into())
        );
        assert!(post(port, TOKEN, "hi").starts_with("HTTP/1.1 200"));

        door.close();
        std::thread::sleep(Duration::from_millis(200));
        assert!(TcpStream::connect((Ipv4Addr::LOCALHOST, port)).is_err());
    }
}
