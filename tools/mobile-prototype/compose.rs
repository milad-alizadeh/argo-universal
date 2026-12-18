// Persistent offscreen Compose peer. Only one component is transferred per commit.
use std::{
    cell::RefCell,
    io::{self, BufRead, BufReader, Read, Write},
    process::{Child, ChildStdout, Command, Stdio},
    rc::Rc,
};
struct Process {
    child: Child,
    out: BufReader<ChildStdout>,
}
pub struct Peer {
    process: Rc<RefCell<Process>>,
    // What the process expects before a command meant for this peer.
    prefix: &'static str,
}
impl Peer {
    pub fn start() -> io::Result<Self> {
        Self::launch(Command::new("bash").arg("compose.sh"))
    }
    #[cfg(not(arena))]
    pub fn argo_activity() -> io::Result<Self> {
        Self::launch(Command::new("bash").arg("android-layout/argo/run.sh"))
    }
    /// The state modules inside the Activity's own JVM.
    #[cfg(not(arena))]
    pub fn state(&self) -> Self {
        Self {
            process: self.process.clone(),
            prefix: "state ",
        }
    }
    pub fn android_state() -> io::Result<Self> {
        let (path, app) = if cfg!(arena) {
            ("../android-state/run.sh", "arena")
        } else {
            ("android-state/run.sh", "argo")
        };
        Self::launch(Command::new("bash").args([path, app]))
    }
    fn launch(command: &mut Command) -> io::Result<Self> {
        let mut child = command
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()?;
        let out = BufReader::new(child.stdout.take().unwrap());
        Ok(Self {
            process: Rc::new(RefCell::new(Process { child, out })),
            prefix: "",
        })
    }
    pub fn pixels(&mut self) -> io::Result<Vec<u8>> {
        let mut bytes = vec![0; 656 * 104 * 4];
        self.process.borrow_mut().out.read_exact(&mut bytes)?;
        Ok(bytes)
    }
    pub fn call(&mut self, cmd: &str) -> io::Result<String> {
        let process = &mut *self.process.borrow_mut();
        let input = process.child.stdin.as_mut().unwrap();
        writeln!(input, "{}{cmd}", self.prefix)?;
        let mut line = String::new();
        process.out.read_line(&mut line)?;
        if line.is_empty() {
            return Err(io::Error::other("JVM peer closed"));
        }
        Ok(line.trim().to_owned())
    }
}
impl Drop for Process {
    fn drop(&mut self) {
        drop(self.child.stdin.take());
        let _ = self.child.wait();
    }
}
