import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Activity,
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  AudioLines,
  BarChart3,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock3,
  FileText,
  Fingerprint,
  FolderKanban,
  Gauge,
  Lightbulb,
  LockKeyhole,
  LogOut,
  Menu,
  MessageSquareText,
  Play,
  Plus,
  Quote,
  Search,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Target,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  api,
  type Claim,
  type Direction,
  type Health,
  type LlmCall,
  type ModelId,
  type Project,
  type ProjectCard,
  type Turn,
} from "./api";

const plural = (n: number, singular: string, pluralWord = `${singular}s`) =>
  `${n} ${n === 1 ? singular : pluralWord}`;

type View =
  | "Overview"
  | "Hypotheses"
  | "Interviews"
  | "Evidence ledger"
  | "Decision memo"
  | "Settings";
type Modal =
  "new-project" | "upload" | "dispute" | "delete" | "magic-link" | null;
const nav: [View, any][] = [
  ["Overview", Gauge],
  ["Hypotheses", Target],
  ["Interviews", MessageSquareText],
  ["Evidence ledger", ClipboardCheck],
  ["Decision memo", FileText],
];
const time = (date: string) =>
  new Date(date).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
const cx = (...values: (string | false | undefined)[]) =>
  values.filter(Boolean).join(" ");

function Brand() {
  return (
    <div className="brand">
      <span className="brand-mark">
        <span />
      </span>
      <span>plumbline</span>
    </div>
  );
}
function App() {
  const [sessionReady, setSessionReady] = useState(false),
    [accountEmail, setAccountEmail] = useState(""),
    [emailDraft, setEmailDraft] = useState(""),
    [emailSent, setEmailSent] = useState(false),
    [emailError, setEmailError] = useState(""),
    [view, setView] = useState<View>("Overview"),
    [screen, setScreen] = useState<"landing" | "projects" | "workspace">(
      "landing",
    );
  const [projects, setProjects] = useState<ProjectCard[]>([]),
    [projectId, setProjectId] = useState(""),
    [project, setProject] = useState<Project | null>(null),
    [loading, setLoading] = useState(false);
  const [mobileNav, setMobileNav] = useState(false),
    [modal, setModal] = useState<Modal>(null),
    [notice, setNotice] = useState(""),
    [problem, setProblem] = useState("");
  const [projectName, setProjectName] = useState(""),
    [hypothesis, setHypothesis] = useState(""),
    [prediction, setPrediction] = useState(""),
    [prior, setPrior] = useState("50");
  const [transcript, setTranscript] = useState(""),
    [label, setLabel] = useState(""),
    [consent, setConsent] = useState(false),
    [redaction, setRedaction] = useState<{
      text: string;
      count: number;
      malformed: number;
      words: number;
      turns: {
        idx: number;
        speaker: string;
        body: string;
        is_question: boolean;
      }[];
    } | null>(null),
    [fileName, setFileName] = useState("");
  const [groqKey, setGroqKey] = useState(""),
    [freeTierConfirmed, setFreeTierConfirmed] = useState(false),
    [selectedModel, setSelectedModel] = useState<ModelId>("openai/gpt-oss-20b"),
    [useLocalOnly, setUseLocalOnly] = useState(false),
    [plantFakeQuote, setPlantFakeQuote] = useState(false),
    [uploadIdempotencyKey, setUploadIdempotencyKey] = useState(() =>
      crypto.randomUUID(),
    ),
    [submittingUpload, setSubmittingUpload] = useState(false),
    [runningCritique, setRunningCritique] = useState(false),
    [health, setHealth] = useState<Health | null>(null),
    [search, setSearch] = useState(""),
    [filter, setFilter] = useState("All evidence"),
    [expandedInterview, setExpandedInterview] = useState(""),
    [selected, setSelected] = useState<{
      interview: string;
      turn: number;
      quote: string;
      start?: number;
      end?: number;
    } | null>(null);
  const [changeMind, setChangeMind] = useState("");
  const [pendingJob, setPendingJob] = useState<{
      id: string;
      label: string;
    } | null>(null),
    [jobStatus, setJobStatus] = useState(""),
    [disputeClaim, setDisputeClaim] = useState<Claim | null>(null),
    [disputeReason, setDisputeReason] = useState(""),
    [disputeDirection, setDisputeDirection] = useState<Direction | "">("");
  const toastTimer = useRef<number | null>(null);
  const toast = useCallback((message: string) => {
    setNotice(message);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setNotice(""), 4200);
  }, []);
  const loadProjects = useCallback(async () => {
    const result = await api.projects();
    setProjects(result.projects);
    return result.projects;
  }, []);
  const loadProject = useCallback(async (id: string) => {
    if (!id) return;
    setLoading(true);
    try {
      const result = await api.project(id);
      setProject(result.project);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Could not load project.");
    } finally {
      setLoading(false);
    }
  }, []);
  const openProject = useCallback((id: string) => {
    setProjectId(id);
    setView("Overview");
    setScreen("workspace");
    setProblem("");
    window.location.hash = `#project/${id}`;
  }, []);
  const openUploadModal = useCallback(() => {
    setLabel("");
    setTranscript("");
    setRedaction(null);
    setConsent(false);
    setFileName("");
    setPlantFakeQuote(false);
    setUploadIdempotencyKey(crypto.randomUUID());
    setModal("upload");
  }, []);
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const healthState = await api.health().catch(() => null);
        if (!live) return;
        if (healthState) setHealth(healthState);
        let state = await api.session();
        if (!state.guest && !state.email) state = await api.startSession();
        if (!live) return;
        setAccountEmail(state.email || "");
        setSessionReady(true);
        const list = await loadProjects();
        if (!live) return;
        setProjects(list);
        const hash = window.location.hash;
        const projMatch = hash.match(/^#project\/([a-f0-9-]{36})$/i);
        if (projMatch && list.some((p) => p.id === projMatch[1])) {
          setProjectId(projMatch[1]);
          setScreen("workspace");
        } else if (hash === "#projects") {
          setScreen("projects");
        }
      } catch (e) {
        if (live)
          setProblem(
            e instanceof Error ? e.message : "Unable to start a guest session.",
          );
      }
    })();
    return () => {
      live = false;
    };
  }, [loadProjects]);
  useEffect(() => {
    if (screen === "workspace" && projectId) void loadProject(projectId);
  }, [projectId, screen, loadProject]);
  useEffect(() => {
    if (project) setChangeMind(project.change_mind || "");
  }, [project?.id, project?.change_mind]);
  useEffect(() => {
    if (!pendingJob) return;
    let alive = true,
      finished = false,
      source: EventSource | null = null;
    const finish = async (status: {
      status: string;
      last_error: string | null;
    }) => {
      if (finished || !alive) return;
      finished = true;
      source?.close();
      setPendingJob(null);
      setJobStatus("");
      await loadProject(projectId);
      await loadProjects();
      if (status.status === "complete")
        toast(
          status.last_error
            ? `Analysis completed with local fallback: ${status.last_error}`
            : `${pendingJob.label} analyzed. Quotes were checked against the stored transcript.`,
        );
      else toast(status.last_error || "Analysis failed after retries.");
    };
    const poll = async () => {
      try {
        const status = await api.job(pendingJob.id);
        if (!alive) return;
        setJobStatus(status.stage);
        if (status.status === "complete" || status.status === "dead")
          await finish(status);
      } catch (e) {
        if (alive) {
          setPendingJob(null);
          toast(
            e instanceof Error ? e.message : "Could not read the analysis job.",
          );
        }
      }
    };
    let timer: number | null = null;
    const startPolling = () => {
      if (timer || !alive || finished) return;
      void poll();
      timer = window.setInterval(() => void poll(), 1800);
    };
    if (pendingJob.id.startsWith("local-")) {
      startPolling();
    } else {
      try {
        source = new EventSource(`/api/jobs/${pendingJob.id}/events`);
        source.addEventListener("progress", (event) => {
          try {
            const status = JSON.parse((event as MessageEvent).data) as {
              status: string;
              stage: string;
              last_error: string | null;
            };
            if (!alive) return;
            setJobStatus(status.stage);
            if (status.status === "complete" || status.status === "dead")
              void finish(status);
          } catch {}
        });
        source.onerror = () => {
          source?.close();
          startPolling();
        };
      } catch {
        startPolling();
      }
    }
    return () => {
      alive = false;
      source?.close();
      if (timer) window.clearInterval(timer);
    };
  }, [pendingJob, projectId, loadProject, loadProjects, toast]);
  useEffect(() => {
    if (selected) {
      const id = `turn-${selected.interview}-${selected.turn}`;
      window.setTimeout(
        () =>
          document
            .getElementById(id)
            ?.scrollIntoView({ behavior: "smooth", block: "center" }),
        100,
      );
    }
  }, [selected, project]);

  const update = async () => {
    if (projectId) {
      await loadProject(projectId);
      await loadProjects();
    }
  };
  const act = async (fn: () => Promise<unknown>, success?: string) => {
    setProblem("");
    try {
      await fn();
      if (success) toast(success);
    } catch (e) {
      const message = e instanceof Error ? e.message : "The request failed.";
      setProblem(message);
      toast(message);
    }
  };
  const createProject = async (sample: boolean) => {
    setLoading(true);
    try {
      const result = sample
        ? await api.sample()
        : await api.createProject(projectName);
      await loadProjects();
      setProjectName("");
      setModal(null);
      openProject(result.project.id);
    } catch (e) {
      setProblem(
        e instanceof Error ? e.message : "Project could not be created.",
      );
    } finally {
      setLoading(false);
    }
  };
  const addHypothesis = async () => {
    if (!project || !hypothesis.trim() || !prediction.trim()) return;
    await act(async () => {
      await api.addHypotheses(project.id, [
        {
          statement: hypothesis.trim(),
          prediction: prediction.trim(),
          confidence: Math.min(100, Math.max(0, Number(prior) || 0)) / 100,
        },
      ]);
      await update();
      setHypothesis("");
      setPrediction("");
      setPrior("50");
    }, "Hypothesis added. Seal the new prediction before uploading evidence.");
  };
  const seal = async () => {
    if (!project) return;
    await act(async () => {
      await api.seal(project.id);
      await update();
    }, "Predictions sealed into the project hash chain.");
  };
  const previewTranscript = async () => {
    if (!transcript.trim()) {
      toast("Paste a transcript or choose a file first.");
      return;
    }
    await act(async () => {
      const result = await api.preview(transcript);
      setRedaction({
        text: result.redacted_text,
        count: result.redactions,
        malformed: result.malformed_lines,
        words: result.words,
        turns: result.turns,
      });
    }, "Redaction preview is ready. Original text remains editable.");
  };
  const saveInterview = async () => {
    if (!project || !redaction || !consent || submittingUpload) return;
    if (groqKey.trim() && !useLocalOnly && !freeTierConfirmed) {
      toast("Confirm your Groq key uses a free tier with billing disabled.");
      return;
    }
    setSubmittingUpload(true);
    try {
      await act(async () => {
        const interviewLabel = label.trim() || fileName || "Interview";
        const result = await api.addInterview(project.id, {
          label: interviewLabel,
          text: transcript,
          key: groqKey.trim(),
          model: selectedModel,
          useLocal: useLocalOnly,
          plantFakeQuote,
          freeTierConfirmed,
          idempotencyKey: uploadIdempotencyKey,
        });
        setModal(null);
        setTranscript("");
        setRedaction(null);
        setConsent(false);
        setFileName("");
        setPlantFakeQuote(false);
        setUploadIdempotencyKey(crypto.randomUUID());
        setPendingJob({
          id: result.job_id,
          label: interviewLabel,
        });
        setJobStatus("queued");
        await loadProject(project.id);
      }, "Transcript queued.");
    } finally {
      setSubmittingUpload(false);
    }
  };
  const runCritique = async () => {
    if (!project || runningCritique) return;
    if (groqKey.trim() && !freeTierConfirmed) {
      toast("Confirm your Groq key uses a free tier with billing disabled in Settings.");
      return;
    }
    setRunningCritique(true);
    try {
      await act(async () => {
        const result = await api.runCritique(
          project.id,
          groqKey.trim(),
          freeTierConfirmed,
        );
        setProject(result.project);
      }, "Devil’s-advocate critique generated with openai/gpt-oss-120b.");
    } finally {
      setRunningCritique(false);
    }
  };
  const review = async (
    claim: Claim,
    status: "pending" | "accepted" | "disputed",
    reason = "",
    direction?: Direction,
  ) => {
    await act(
      async () => {
        await api.review(claim.id, status, reason, direction);
        setDisputeClaim(null);
        setDisputeReason("");
        setDisputeDirection("");
        await update();
      },
      status === "accepted"
        ? "Evidence accepted and logged."
        : status === "disputed"
          ? "Dispute recorded with your reason."
          : "Review reset to pending.",
    );
  };
  const exportMemo = async () => {
    if (!project) return;
    await act(async () => {
      const result = await api.memo(project.id),
        blob = new Blob([result.markdown], {
          type: "text/markdown;charset=utf-8",
        }),
        href = URL.createObjectURL(blob),
        a = document.createElement("a");
      a.href = href;
      a.download = `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-decision-memo.md`;
      a.click();
      URL.revokeObjectURL(href);
    }, "Decision memo exported.");
  };
  const saveChangeMind = async () => {
    if (!project) return;
    await act(async () => {
      await api.saveMind(project.id, changeMind);
      await update();
    }, "Founder note saved to the decision memo.");
  };
  const removeProject = async () => {
    if (!project) return;
    await act(async () => {
      await api.deleteProject(project.id);
      setProject(null);
      setProjectId("");
      setModal(null);
      setScreen("projects");
      await loadProjects();
    }, "Project and its stored data were deleted.");
  };
  const logout = async () => {
    await act(async () => {
      await api.endSession();
      await api.startSession();
      setAccountEmail("");
      setProject(null);
      setProjectId("");
      setScreen("projects");
      await loadProjects();
    }, "Session ended. A fresh private guest workspace is ready.");
  };
  const sendMagicLink = async (email: string) => {
    setEmailSent(false);
    setEmailError("");
    try {
      await api.magicLink(email);
      setEmailSent(true);
    } catch (e) {
      setEmailError(
        e instanceof Error ? e.message : "Could not send sign-in link.",
      );
    }
  };
  const visibleClaims = useMemo(() => {
    if (!project) return [];
    return project.claims.filter(
      (c) =>
        (filter === "All evidence" || c.direction === filter) &&
        (!search ||
          `${c.label} ${c.quote} ${c.hypothesis}`
            .toLowerCase()
            .includes(search.toLowerCase())),
    );
  }, [project, filter, search]);
  const pendingContradictions =
    project?.claims.filter(
      (c) => c.direction === "Contradicts" && c.review === "pending",
    ).length || 0;
  const gateOpen =
    !!project &&
    !project.claims.some(
      (c) => c.direction === "Contradicts" && c.review === "pending",
    );
  const unsealed = project?.hypotheses.some((h) => !h.locked) || false;

  if (!sessionReady)
    return (
      <div className="boot-screen">
        <Brand />
        <p>{problem || "Opening your private workspace…"}</p>
        {problem && (
          <button
            className="btn btn-secondary"
            onClick={() => window.location.reload()}
          >
            Try again
          </button>
        )}
      </div>
    );
  if (screen === "landing")
    return (
      <Landing
        onStart={() => {
          setScreen("projects");
          window.location.hash = "#projects";
        }}
        onSample={() => {
          setScreen("projects");
          window.location.hash = "#projects";
          void createProject(true);
        }}
      />
    );
  if (screen === "projects")
    return (
      <Projects
        projects={projects}
        loading={loading}
        problem={problem}
        accountEmail={accountEmail}
        onSignIn={() => {
          setEmailDraft("");
          setEmailSent(false);
          setEmailError("");
          setModal("magic-link");
        }}
        emailDraft={emailDraft}
        setEmailDraft={setEmailDraft}
        emailSent={emailSent}
        emailError={emailError}
        onMagicLink={() => void sendMagicLink(emailDraft)}
        onCreate={() => {
          setProjectName("");
          setModal("new-project");
        }}
        onSample={() => void createProject(true)}
        onOpen={openProject}
        onHome={() => setScreen("landing")}
        modal={modal}
        setModal={setModal}
        projectName={projectName}
        setProjectName={setProjectName}
        create={() => void createProject(false)}
        busy={loading}
        toast={toast}
      />
    );

  return (
    <div className="app-shell">
      <aside className={cx("sidebar", mobileNav && "sidebar-open")}>
        <div className="sidebar-head">
          <button
            className="brand-button"
            onClick={() => setScreen("projects")}
          >
            <Brand />
          </button>
          <button
            className="icon-btn mobile-close"
            onClick={() => setMobileNav(false)}
            aria-label="Close navigation"
          >
            <X size={17} />
          </button>
        </div>
        <button
          className="workspace-switch"
          onClick={() => setScreen("projects")}
        >
          <span className="workspace-avatar">
            {project?.name.slice(0, 1).toUpperCase() || "P"}
          </span>
          <span>
            <b>{project?.name || "Workspace"}</b>
            <small>
              {accountEmail ? "Signed-in workspace" : "Private guest workspace"}
            </small>
          </span>
          <ChevronDown size={15} />
        </button>
        <button
          className="new-project"
          onClick={() => {
            setProjectName("");
            setModal("new-project");
          }}
        >
          <Plus size={16} /> New project
        </button>
        <div className="nav-caption">PROJECT</div>
        <nav>
          {nav.map(([name, Icon]) => (
            <button
              key={name}
              className={cx("nav-link", view === name && "nav-active")}
              onClick={() => {
                setView(name);
                setMobileNav(false);
                setProblem("");
              }}
            >
              <Icon size={17} />
              {name}
              {name === "Evidence ledger" && (
                <span className="nav-count">{project?.claims.length || 0}</span>
              )}
              {name === "Decision memo" && pendingContradictions > 0 && (
                <span className="nav-count">{pendingContradictions}</span>
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="privacy-card">
            <ShieldCheck size={17} />
            <div>
              <b>{accountEmail ? "Signed-in session" : "Guest session"}</b>
              <small>Transcript retention: 30 days</small>
            </div>
          </div>
          <button className="nav-link" onClick={() => setView("Settings")}>
            <Settings2 size={17} />
            Settings
          </button>
          <button className="nav-link" onClick={() => setScreen("projects")}>
            <ChevronLeft size={17} />
            All projects
          </button>
        </div>
      </aside>
      {mobileNav && (
        <div className="mobile-scrim" onClick={() => setMobileNav(false)} />
      )}
      <main className="main-area">
        <header className="topbar">
          <div className="top-left">
            <button
              className="icon-btn mobile-menu"
              onClick={() => setMobileNav(true)}
              aria-label="Open navigation"
            >
              <Menu size={19} />
            </button>
            <div className="breadcrumb">
              <button onClick={() => setScreen("projects")}>Projects</button>
              <ChevronRight size={13} />
              <strong>{project?.name || "Loading project"}</strong>
            </div>
          </div>
          <div className="top-actions">
            <span className="quota-pill">
              <span className="quota-dot" />{" "}
              {accountEmail ||
                (project?.is_sample
                  ? "ILLUSTRATIVE SAMPLE"
                  : "GUEST WORKSPACE")}
            </span>
            {!accountEmail && (
              <button
                className="btn btn-secondary top-sign-in"
                onClick={() => {
                  setEmailDraft("");
                  setEmailSent(false);
                  setEmailError("");
                  setModal("magic-link");
                }}
              >
                Sign in
              </button>
            )}
            <button
              className="icon-btn"
              title="Settings and help"
              onClick={() => setView("Settings")}
            >
              <BookOpen size={17} />
            </button>
            <button
              className="top-avatar"
              title="Sign out"
              onClick={() => void logout()}
            >
              <LogOut size={14} />
            </button>
          </div>
        </header>
        <div className="page-wrap">
          {problem && (
            <div className="notice-banner">
              <span>{problem}</span>
              <button onClick={() => setProblem("")} aria-label="Dismiss">
                <X size={15} />
              </button>
            </div>
          )}
          {!project && loading ? (
            <div className="loading-card">
              <Activity size={18} /> Loading project…
            </div>
          ) : !project ? (
            <div className="loading-card">
              Project not found.{" "}
              <button onClick={() => setScreen("projects")}>
                Return to projects
              </button>
            </div>
          ) : (
            <>
              <div className="page-heading">
                <div>
                  <div className="eyebrow">
                    <span className="status-dot" />
                    {project.is_sample
                      ? "ILLUSTRATIVE SAMPLE PROJECT"
                      : pendingJob
                        ? `ANALYSIS · ${jobStatus.toUpperCase()}`
                        : "PRIVATE PROJECT · RETENTION UNTIL " +
                          new Date(
                            project.retention_until,
                          ).toLocaleDateString()}
                  </div>
                  <h1>
                    {view === "Overview" ? "Your evidence, at a glance" : view}
                  </h1>
                  <p>
                    {view === "Overview"
                      ? "A clear read on what customers said, what you expected, and how sure the evidence makes you."
                      : view === "Hypotheses"
                        ? "Write down the belief and expected result before new interviews are analyzed."
                        : view === "Interviews"
                          ? "Each transcript is parsed, redacted before analysis, and linked to its source turns."
                          : view === "Evidence ledger"
                            ? "Every proposed claim links back to an exact, transcript-verified quote."
                            : view === "Decision memo"
                              ? "An evidence-linked account of what you learned and where uncertainty remains."
                              : "Project privacy, provider settings, and an audit trail of changes."}
                  </p>
                </div>
                <div className="heading-actions">
                  <button
                    className="btn btn-secondary"
                    disabled={!project.sealed || unsealed}
                    title={unsealed ? "Seal your newest predictions first" : ""}
                    onClick={openUploadModal}
                  >
                    <Upload size={15} /> Add interview
                  </button>
                  <button
                    className="btn btn-primary"
                    onClick={() => setView("Decision memo")}
                  >
                    <FileText size={15} /> Open memo
                  </button>
                </div>
              </div>
              {view === "Overview" && (
                <Overview
                  project={project}
                  onNavigate={setView}
                />
              )}
              {view === "Hypotheses" && (
                <Hypotheses
                  project={project}
                  hypothesis={hypothesis}
                  setHypothesis={setHypothesis}
                  prediction={prediction}
                  setPrediction={setPrediction}
                  prior={prior}
                  setPrior={setPrior}
                  add={addHypothesis}
                  seal={seal}
                  busy={loading}
                />
              )}
              {view === "Interviews" && (
                <Interviews
                  project={project}
                  expanded={expandedInterview}
                  setExpanded={setExpandedInterview}
                  selected={selected}
                  onAdd={openUploadModal}
                  pendingJob={pendingJob}
                  jobStatus={jobStatus}
                />
              )}
              {view === "Evidence ledger" && (
                <Ledger
                  claims={visibleClaims}
                  project={project}
                  search={search}
                  setSearch={setSearch}
                  filter={filter}
                  setFilter={setFilter}
                  onReview={(claim) => void review(claim, "accepted")}
                  onUndo={(claim) => void review(claim, "pending")}
                  onDispute={(claim) => {
                    setDisputeClaim(claim);
                    setDisputeReason("");
                    setDisputeDirection(claim.direction);
                    setModal("dispute");
                  }}
                  onTranscript={(claim) => {
                    setExpandedInterview(claim.interview_id);
                    setSelected({
                      interview: claim.interview_id,
                      turn: claim.turn_idx,
                      quote: claim.quote,
                      start: claim.quote_start,
                      end: claim.quote_end,
                    });
                    setView("Interviews");
                  }}
                />
              )}
              {view === "Decision memo" && (
                <Memo
                  project={project}
                  canExport={gateOpen}
                  pending={pendingContradictions}
                  changeMind={changeMind}
                  setChangeMind={setChangeMind}
                  onSaveMind={() => void saveChangeMind()}
                  onReview={() => setView("Evidence ledger")}
                  onExport={() => void exportMemo()}
                  onRunCritique={() => void runCritique()}
                  runningCritique={runningCritique}
                  canRunCritique={Boolean(
                    groqKey.trim() || health?.server_groq_configured,
                  )}
                  onEvidence={(claim) => {
                    setExpandedInterview(claim.interview_id);
                    setSelected({
                      interview: claim.interview_id,
                      turn: claim.turn_idx,
                      quote: claim.quote,
                      start: claim.quote_start,
                      end: claim.quote_end,
                    });
                    setView("Interviews");
                  }}
                  onTurn={(id, turn) => {
                    setExpandedInterview(id);
                    setSelected({ interview: id, turn, quote: "" });
                    setView("Interviews");
                  }}
                />
              )}
              {view === "Settings" && (
                <Settings
                  project={project}
                  apiKey={groqKey}
                  setApiKey={setGroqKey}
                  freeTierConfirmed={freeTierConfirmed}
                  setFreeTierConfirmed={setFreeTierConfirmed}
                  selectedModel={selectedModel}
                  setSelectedModel={setSelectedModel}
                  serverGroqConfigured={Boolean(health?.server_groq_configured)}
                  onDelete={() => setModal("delete")}
                />
              )}
            </>
          )}
        </div>
      </main>
      {modal === "new-project" && (
        <Modal
          title="Create a project"
          subtitle="Start by recording what you believe and what you expect to hear."
          onClose={() => setModal(null)}
        >
          <label className="field-label">
            Project name
            <input
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              maxLength={100}
              placeholder="e.g. Onboarding discovery"
            />
          </label>
          <div className="modal-actions">
            <button className="text-button" onClick={() => setModal(null)}>
              Cancel
            </button>
            <button
              className="btn btn-primary"
              disabled={!projectName.trim() || loading}
              onClick={() => void createProject(false)}
            >
              <Plus size={15} /> Create project
            </button>
          </div>
        </Modal>
      )}
      {modal === "magic-link" && (
        <Modal
          title="Sign in with email"
          subtitle="We’ll email a one-time link. Signing in carries this guest session’s projects into your account."
          onClose={() => setModal(null)}
        >
          <label className="field-label">
            Email address
            <input
              type="email"
              autoComplete="email"
              value={emailDraft}
              onChange={(e) => setEmailDraft(e.target.value)}
              placeholder="you@example.com"
            />
          </label>
          {emailError && <div className="notice-banner">{emailError}</div>}
          {emailSent && (
            <div className="gate-banner">
              <CheckCircle2 size={17} />
              <span>
                <b>Check your inbox</b>
                <small>
                  The link expires in 15 minutes. You can keep using Plumbline
                  as a guest.
                </small>
              </span>
            </div>
          )}
          <div className="modal-actions">
            <button className="text-button" onClick={() => setModal(null)}>
              Continue as guest
            </button>
            <button
              className="btn btn-primary"
              disabled={!emailDraft.includes("@")}
              onClick={() => void sendMagicLink(emailDraft)}
            >
              <ArrowRight size={15} /> Email sign-in link
            </button>
          </div>
        </Modal>
      )}
      {modal === "upload" && (
        <Modal
          title="Add an interview"
          subtitle="Text is redacted in this service before it is stored or sent to a model."
          onClose={() => setModal(null)}
          wide
        >
          <div
            className="drop-zone"
            onClick={() => document.getElementById("transcript-file")?.click()}
          >
            <input
              id="transcript-file"
              type="file"
              accept=".txt,.md,.vtt,.srt,text/plain"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                if (file.size > 2 * 1024 * 1024) {
                  toast("Files must be 2 MB or smaller.");
                  return;
                }
                setFileName(file.name);
                setLabel(file.name.replace(/\.[^.]+$/, ""));
                const reader = new FileReader();
                reader.onload = () => {
                  setTranscript(String(reader.result || ""));
                  setRedaction(null);
                };
                reader.readAsText(file);
              }}
            />
            <span className="drop-icon">
              <Upload size={19} />
            </span>
            <b>{fileName || "Choose a transcript file"}</b>
            <span>TXT, MD, VTT or SRT · up to 2 MB</span>
          </div>
          <label className="field-label">
            Interview label
            <input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              maxLength={120}
              placeholder="Customer interview 1"
            />
          </label>
          <label className="field-label">
            Paste or review the transcript
            <textarea
              value={transcript}
              onChange={(e) => {
                setTranscript(e.target.value);
                setRedaction(null);
              }}
              rows={8}
              placeholder="Interviewer: Tell me about the last time…"
            />
          </label>
          <div className="redaction-preview">
            <div className="redaction-icon">
              <ShieldCheck size={16} />
            </div>
            <div>
              <b>
                {redaction
                  ? `${redaction.count} values masked · ${redaction.turns.length} turns parsed`
                  : "Preview redactions before processing"}
              </b>
              <span>
                {redaction
                  ? `${redaction.malformed} malformed lines will be reported. Original text is still available above.`
                  : "Email addresses, URLs, phone numbers, and full names in speaker labels are detected before storage."}
              </span>
              <button type="button" onClick={() => void previewTranscript()}>
                {redaction ? "Refresh preview" : "Preview redactions"}{" "}
                <ArrowRight size={12} />
              </button>
              {redaction && (
                <pre className="redacted-text-preview">{redaction.text}</pre>
              )}
            </div>
          </div>
          <label className="consent-row">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
            />
            <span>
              I have permission to process this interview. I understand a free
              model provider may retain redacted inputs when I choose
              model-assisted analysis.
            </span>
          </label>
          <label className="field-label">
            Extraction engine
            <select
              className="field-select"
              value={useLocalOnly ? "local" : selectedModel}
              onChange={(e) => {
                if (e.target.value === "local") {
                  setUseLocalOnly(true);
                } else {
                  setUseLocalOnly(false);
                  setSelectedModel(e.target.value as ModelId);
                }
              }}
            >
              <option value="openai/gpt-oss-20b">
                Groq free tier · openai/gpt-oss-20b (fast extractor, recommended)
              </option>
              <option value="openai/gpt-oss-120b">
                Groq free tier · openai/gpt-oss-120b (larger open-weight model)
              </option>
              <option value="local">
                Local deterministic rules (offline, no model call)
              </option>
            </select>
            <small>
              {health?.server_groq_configured && !groqKey.trim() && !useLocalOnly
                ? "This hosted instance has a rate-limited free-tier Groq key configured ($0.00). No personal key required."
                : "Redacted transcripts are chunked under Groq’s 8,000 TPM free limit. Only verified verbatim quotes are saved."}
            </small>
          </label>
          {!useLocalOnly && (
            <>
              <label className="field-label provider-field">
                Optional BYOK Groq key (overrides shared free demo key)
                <input
                  type="password"
                  autoComplete="off"
                  value={groqKey}
                  onChange={(e) => setGroqKey(e.target.value)}
                  placeholder="Paste a free-tier Groq API key (kept in memory only)"
                />
                <small>
                  Leave blank to use{" "}
                  {health?.server_groq_configured
                    ? "the server’s shared free-tier Groq key"
                    : "local deterministic rules"}
                  . Keys are never written to the database or logs.
                </small>
              </label>
              {groqKey.trim() && (
                <label className="consent-row">
                  <input
                    type="checkbox"
                    checked={freeTierConfirmed}
                    onChange={(e) => setFreeTierConfirmed(e.target.checked)}
                  />
                  <span>
                    I confirm this Groq key uses a free-tier allocation with
                    billing disabled (Equal Access AI compliance).
                  </span>
                </label>
              )}
            </>
          )}
          <label className="consent-row">
            <input
              type="checkbox"
              checked={plantFakeQuote}
              onChange={(e) => setPlantFakeQuote(e.target.checked)}
            />
            <span>
              Plant a fake quote before verification (demo mode — watch the
              verifier catch and drop a fabricated quote).
            </span>
          </label>
          <div className="modal-actions">
            <button className="text-button" onClick={() => setModal(null)}>
              Cancel
            </button>
            <button
              className="btn btn-primary"
              disabled={
                !redaction ||
                !consent ||
                !transcript.trim() ||
                !project?.sealed ||
                unsealed ||
                submittingUpload ||
                (!useLocalOnly && Boolean(groqKey.trim()) && !freeTierConfirmed)
              }
              onClick={() => void saveInterview()}
            >
              <Upload size={15} />{" "}
              {submittingUpload
                ? health?.storage === "vercel-browser"
                  ? "Analyzing…"
                  : "Queueing…"
                : "Analyze interview"}
            </button>
          </div>
          {redaction && (
            <div className="modal-footnote">
              <LockKeyhole size={12} /> Only the redacted transcript is stored.
              The original stays in this tab until you close it.
            </div>
          )}
        </Modal>
      )}
      {modal === "dispute" && disputeClaim && (
        <Modal
          title="Dispute this evidence"
          subtitle="Your note is saved with this claim and included in the decision memo."
          onClose={() => setModal(null)}
        >
          <blockquote className="modal-quote">
            “{disputeClaim.quote}”
          </blockquote>
          <label className="field-label">
            Why does this evidence not change your view?
            <textarea
              rows={4}
              value={disputeReason}
              onChange={(e) => setDisputeReason(e.target.value)}
              maxLength={2000}
              placeholder="Explain the context or reason for your interpretation. (At least 10 characters)"
            />
          </label>
          <div className="reason-count">
            {disputeReason.trim().length}/10 minimum
          </div>
          <label className="field-label">
            Optional direction override (if misclassified)
            <select
              className="field-select"
              value={disputeDirection || disputeClaim.direction}
              onChange={(e) => setDisputeDirection(e.target.value as Direction)}
            >
              <option value="Contradicts">Contradicts</option>
              <option value="Supports">Supports</option>
              <option value="Neutral">Neutral</option>
            </select>
          </label>
          <div className="modal-actions">
            <button className="text-button" onClick={() => setModal(null)}>
              Cancel
            </button>
            <button
              className="btn btn-primary"
              disabled={disputeReason.trim().length < 10}
              onClick={() =>
                void review(
                  disputeClaim,
                  "disputed",
                  disputeReason.trim(),
                  disputeDirection &&
                    disputeDirection !== disputeClaim.direction
                    ? disputeDirection
                    : undefined,
                )
              }
            >
              <Check size={15} /> Save dispute
            </button>
          </div>
        </Modal>
      )}
      {modal === "delete" && (
        <Modal
          title="Delete this project?"
          subtitle="This permanently removes transcripts, turns, claims, hypotheses, audit events, and model call records."
          onClose={() => setModal(null)}
        >
          <div className="delete-project-name">
            <Trash2 size={17} />
            <b>{project?.name}</b>
          </div>
          <p className="delete-note">
            This action cannot be undone. Deletion applies only to this project.
          </p>
          <div className="modal-actions">
            <button className="text-button" onClick={() => setModal(null)}>
              Keep project
            </button>
            <button
              className="btn btn-danger"
              onClick={() => void removeProject()}
            >
              <Trash2 size={14} /> Delete project
            </button>
          </div>
        </Modal>
      )}
      {notice && (
        <div className="toast">
          <CheckCircle2 size={16} />
          {notice}
        </div>
      )}
    </div>
  );
}

function Landing({
  onStart,
  onSample,
}: {
  onStart: () => void;
  onSample: () => void;
}) {
  return (
    <div className="landing">
      <header className="landing-nav">
        <Brand />
        <nav>
          <a href="#product">Product</a>
          <a href="#how">How it works</a>
          <a href="#trust">Trust & privacy</a>
          <a href="#pricing">Free &amp; open</a>
        </nav>
        <button className="btn btn-primary" onClick={onStart}>
          Get started free <ArrowRight size={15} />
        </button>
      </header>
      <main>
        <section className="hero" id="product">
          <div className="hero-copy">
            <span className="hero-eyebrow">
              <Target size={13} /> BUILT FOR FOUNDERS
            </span>
            <h1>
              Validate. Verify.
              <br />
              Build with <em>confidence.</em>
            </h1>
            <p>
              Plumbline is the customer-discovery workspace that turns
              interviews into traceable evidence. Test hypotheses against what
              people did and said, while keeping contradictions and uncertainty
              in view.
            </p>
            <div className="hero-buttons">
              <button className="btn btn-primary btn-large" onClick={onStart}>
                Start for free <ArrowRight size={16} />
              </button>
              <button
                className="btn btn-secondary btn-large"
                onClick={onSample}
              >
                <span className="play-icon">
                  <Play size={11} fill="currentColor" />
                </span>{" "}
                Explore a guided sample
              </button>
            </div>
            <div className="hero-assurances">
              <span>
                <ShieldCheck size={15} /> Private guest workspace
              </span>
              <i />
              <span>
                <Fingerprint size={15} /> Seal before new evidence
              </span>
              <i />
              <span>
                <Activity size={15} /> Local rules or your free model key
              </span>
            </div>
          </div>
          <div className="hero-art">
            <div className="hero-visual">
              <div className="visual-top">
                <Brand />
                <span className="live-pill">
                  <i /> EVIDENCE WORKSPACE
                </span>
              </div>
              <div className="visual-project">
                <div>
                  <small>YOUR DISCOVERY PROJECT</small>
                  <b>Customer discovery</b>
                </div>
                <span className="visual-date">
                  Live workspace <ChevronDown size={12} />
                </span>
              </div>
              <div className="visual-stat-row">
                <div className="visual-stat">
                  <span>HYPOTHESES</span>
                  <b>03</b>
                  <small>
                    <Fingerprint size={12} /> sealed first
                  </small>
                </div>
                <div className="visual-stat">
                  <span>INTERVIEWS</span>
                  <b>03</b>
                  <small>turn-linked records</small>
                </div>
                <div className="visual-stat">
                  <span>QUOTE CHECK</span>
                  <b>Exact</b>
                  <small>
                    <ShieldCheck size={12} /> source verified
                  </small>
                </div>
              </div>
              <div className="visual-evidence-head">
                <span>
                  <AudioLines size={15} /> EVIDENCE LEDGER
                </span>
                <button onClick={onStart}>
                  Open workspace <ArrowUpRight size={12} />
                </button>
              </div>
              <div className="visual-claim visual-contradiction">
                <span className="claim-direction contradict">
                  <ArrowDown size={13} />
                </span>
                <div>
                  <div>
                    <b>Contradictions come first</b>
                    <span className="claim-tag tag-yellow">REVIEW</span>
                  </div>
                  <p>
                    “I block two hours every Friday to call customers. That is
                    how we caught our onboarding drop-off.”
                  </p>
                  <small>Challenges H1 · past behavior · turn linked</small>
                </div>
              </div>
              <div className="visual-claim">
                <span className="claim-direction support">
                  <ArrowUpRight size={13} />
                </span>
                <div>
                  <div>
                    <b>Every claim has a source</b>
                    <span className="claim-tag">VERIFIED</span>
                  </div>
                  <p>
                    “I can introduce you to two other SaaS founders who run into
                    this every week.”
                  </p>
                  <small>Commitment · 5× weight · exact quote match</small>
                </div>
              </div>
              <div className="visual-bottom">
                <div className="confidence-ring">
                  <Check size={16} />
                </div>
                <div>
                  <b>Review before you conclude.</b>
                  <small>
                    Credible interval · sample size · founder judgment
                  </small>
                </div>
                <span className="visual-arrow">
                  <ArrowRight size={16} />
                </span>
              </div>
            </div>
          </div>
        </section>
        <section className="how-section" id="how">
          <div className="section-header">
            <span className="section-overline">
              <i /> HOW IT WORKS <i />
            </span>
            <h2>From ideas to evidence in three steps.</h2>
            <p>
              A full discovery loop, with each claim tied back to the interview
              that produced it.
            </p>
          </div>
          <div className="how-grid">
            <HowCard
              n="01"
              icon={Target}
              title="State your hypotheses"
              text="Write the belief, expected outcome, and prior confidence. Seal predictions into a SHA-256 chain before adding new transcripts."
            />
            <HowCard
              n="02"
              icon={MessageSquareText}
              title="Run customer interviews"
              text="Paste or upload TXT, MD, VTT, or SRT. Review redactions first, then use local rules or your own free-tier Groq key."
            />
            <HowCard
              n="03"
              icon={ClipboardCheck}
              title="Get verified insights"
              text="Exact quote checks, fixed evidence weights, posterior intervals, contradiction review, and an evidence-linked decision memo."
            />
          </div>
        </section>
        <section className="proof-section" id="trust">
          <div className="proof-copy">
            <span className="section-overline">WHY PLUMBLINE</span>
            <h2>Go deeper than surveys and assumptions.</h2>
            <p>
              Keep your reasoning visible from the first hypothesis to the next
              interview. The system shows evidence; the founder makes the call.
            </p>
            <div className="proof-list">
              <ProofItem
                icon={Lightbulb}
                title="Hypothesis-first discovery"
                text="Record what you expect before you inspect new evidence."
              />
              <ProofItem
                icon={Quote}
                title="Verbatim proof"
                text="Every displayed claim must match a stored transcript turn."
              />
              <ProofItem
                icon={Activity}
                title="Built for speed"
                text="Persisted jobs retry safely and resume after a restart."
              />
              <ProofItem
                icon={LockKeyhole}
                title="Human judgment stays central"
                text="Contradictions require a review or reasoned dispute before export."
              />
            </div>
          </div>
          <div className="quote-demo">
            <div className="quote-demo-head">
              <span>
                <AudioLines size={16} /> INTERVIEW EVIDENCE
              </span>
              <span className="verified-label">
                <CheckCircle2 size={13} /> SOURCE VERIFIED
              </span>
            </div>
            <div className="quote-demo-body">
              <div className="avatar-illustration">
                <span>01</span>
                <small>
                  TRANSCRIPT
                  <br />
                  TURN
                </small>
              </div>
              <div className="quote-demo-content">
                <span className="quote-mark">“</span>
                <blockquote>
                  Last month three customers could not finish checkout, so we
                  moved that fix ahead of two features.
                </blockquote>
                <div className="quote-transcript">
                  <span>Customer interview · turn 5</span>
                  <button onClick={onSample}>
                    Explore sample <ArrowUpRight size={12} />
                  </button>
                </div>
                <div className="demo-controls">
                  <span className="play-button">
                    <Play size={11} fill="currentColor" />
                  </span>
                  <span className="audio-track">
                    <i />
                  </span>
                  <span>Verbatim text</span>
                </div>
              </div>
            </div>
            <div className="quote-demo-foot">
              <span className="tag tag-green">PAST BEHAVIOR</span>
              <span>Weight 3×</span>
              <span className="human-check">
                <LockKeyhole size={13} /> Founder review
              </span>
            </div>
          </div>
        </section>
        <section className="closing-cta" id="pricing">
          <div>
            <span className="section-overline">PRIVATE BY DEFAULT</span>
            <h2>Ready to validate your next big idea?</h2>
            <p>
              Start without signup. Your projects stay in a private guest
              workspace.
            </p>
          </div>
          <button className="btn btn-primary btn-large" onClick={onStart}>
            Get started free <ArrowRight size={15} />
          </button>
        </section>
      </main>
      <footer className="landing-footer">
        <Brand />
        <span>Make the next decision with evidence.</span>
        <div>
          <a href="#product">Product</a>
          <a href="#trust">Privacy</a>
          <a href="#how">How it works</a>
          <span>Local guest storage · 30-day project retention</span>
        </div>
      </footer>
    </div>
  );
}

function Projects({
  projects,
  loading,
  problem,
  accountEmail,
  onSignIn,
  emailDraft,
  setEmailDraft,
  emailSent,
  emailError,
  onMagicLink,
  onCreate,
  onSample,
  onOpen,
  onHome,
  modal,
  setModal,
  projectName,
  setProjectName,
  create,
  busy,
  toast,
}: {
  projects: ProjectCard[];
  loading: boolean;
  problem: string;
  accountEmail: string;
  onSignIn: () => void;
  emailDraft: string;
  setEmailDraft: (s: string) => void;
  emailSent: boolean;
  emailError: string;
  onMagicLink: () => void;
  onCreate: () => void;
  onSample: () => void;
  onOpen: (id: string) => void;
  onHome: () => void;
  modal: Modal;
  setModal: (m: Modal) => void;
  projectName: string;
  setProjectName: (v: string) => void;
  create: () => void;
  busy: boolean;
  toast: (s: string) => void;
}) {
  return (
    <div className="projects-page">
      <header className="landing-nav">
        <button className="brand-button" onClick={onHome}>
          <Brand />
        </button>
        <nav>
          <span>
            {accountEmail
              ? "Your Plumbline workspace"
              : "Private guest workspace"}
          </span>
        </nav>
        <div className="projects-account">
          {accountEmail ? (
            <span className="guest-pill">{accountEmail}</span>
          ) : (
            <button className="btn btn-secondary" onClick={onSignIn}>
              Sign in with email
            </button>
          )}
          <span className="guest-pill">
            <span className="quota-dot" />{" "}
            {accountEmail ? "ACCOUNT" : "PRIVATE GUEST"}
          </span>
        </div>
      </header>
      <main className="projects-main">
        <span className="section-overline">YOUR WORKSPACE</span>
        <h1>Your projects, kept together.</h1>
        <p>
          Register hypotheses, review interview evidence, and export a decision
          memo from one private workspace.
        </p>
        <div className="project-actions">
          <button className="btn btn-primary" onClick={onCreate}>
            <Plus size={15} /> New project
          </button>
          <button className="btn btn-secondary" onClick={onSample}>
            <BookOpen size={15} /> Open guided sample
          </button>
        </div>
        {problem && <div className="notice-banner">{problem}</div>}
        <div className="projects-list-head">
          <h2>Recent projects</h2>
          <span>{projects.length} projects</span>
        </div>
        {loading ? (
          <div className="loading-card">Loading projects…</div>
        ) : projects.length ? (
          <div className="projects-grid">
            {projects.map((p) => (
              <button
                className="project-card"
                key={p.id}
                onClick={() => onOpen(p.id)}
              >
                <div className="project-card-top">
                  <span className="project-icon">
                    <FolderKanban size={18} />
                  </span>
                  <span
                    className={cx(
                      "tag",
                      p.is_sample ? "tag-blue" : "tag-neutral",
                    )}
                  >
                    {p.is_sample ? "GUIDED SAMPLE" : "PRIVATE PROJECT"}
                  </span>
                </div>
                <h3>{p.name}</h3>
                <p>
                  {p.sealed
                    ? "Predictions sealed"
                    : "No sealed predictions yet"}
                </p>
                <div className="project-card-foot">
                  <span>
                    {p.interview_count} interviews · {p.claim_count} claims
                  </span>
                  <ArrowUpRight size={15} />
                </div>
              </button>
            ))}
          </div>
        ) : (
          <div className="empty-projects">
            <div className="empty-icon">
              <FolderKanban size={22} />
            </div>
            <h2>No discovery projects yet</h2>
            <p>
              Create a project and register your first hypothesis, or open a
              fully populated guided sample.
            </p>
            <div>
              <button className="btn btn-primary" onClick={onCreate}>
                <Plus size={14} /> Create project
              </button>
              <button className="btn btn-secondary" onClick={onSample}>
                Open sample
              </button>
            </div>
          </div>
        )}
      </main>
      <footer className="projects-footer">
        <span>
          Your guest projects are private to this browser session and expire
          after 30 days.
        </span>
        <button
          onClick={() =>
            toast(
              "Guest sessions use an HttpOnly, SameSite cookie. Project data expires automatically after 30 days.",
            )
          }
        >
          Privacy details <ArrowRight size={13} />
        </button>
      </footer>
      {modal === "new-project" && (
        <Modal
          title="Create a project"
          subtitle="Start by recording what you believe and what you expect to hear."
          onClose={() => setModal(null)}
        >
          <label className="field-label">
            Project name
            <input
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              maxLength={100}
              placeholder="e.g. Onboarding discovery"
            />
          </label>
          <div className="modal-actions">
            <button className="text-button" onClick={() => setModal(null)}>
              Cancel
            </button>
            <button
              className="btn btn-primary"
              disabled={!projectName.trim() || busy}
              onClick={create}
            >
              <Plus size={15} /> Create project
            </button>
          </div>
        </Modal>
      )}
      {modal === "magic-link" && (
        <Modal
          title="Sign in with email"
          subtitle="We will email a one-time link and transfer this guest session's projects into your account."
          onClose={() => setModal(null)}
        >
          <label className="field-label">
            Email address
            <input
              type="email"
              autoComplete="email"
              value={emailDraft}
              onChange={(e) => setEmailDraft(e.target.value)}
              placeholder="you@example.com"
            />
          </label>
          {emailError && <div className="notice-banner">{emailError}</div>}
          {emailSent && (
            <div className="gate-banner">
              <CheckCircle2 size={17} />
              <span>
                <b>Check your inbox</b>
                <small>
                  The sign-in link expires in 15 minutes. Keep using Plumbline
                  as a guest while you wait.
                </small>
              </span>
            </div>
          )}
          <div className="modal-actions">
            <button className="text-button" onClick={() => setModal(null)}>
              Continue as guest
            </button>
            <button
              className="btn btn-primary"
              disabled={!emailDraft.includes("@")}
              onClick={onMagicLink}
            >
              <ArrowRight size={15} /> Email sign-in link
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function Overview({
  project,
  onNavigate,
}: {
  project: Project;
  onNavigate: (v: View) => void;
}) {
  const scored = project.hypotheses.filter((h) => !h.score.insufficient),
    mean = scored.length
      ? Math.round(
          (scored.reduce((n, h) => n + h.score.mean, 0) / scored.length) * 100,
        )
      : null;
  const contras = project.claims.filter((c) => c.direction === "Contradicts");
  const pendingContras = contras.filter((c) => c.review === "pending");
  return (
    <>
      {project.is_sample && project.replay_meta && (
        <div className="replay-banner">
          <span>
            <b>Recorded Groq replay · 0 live calls · $0.00</b> — captured{" "}
            {project.replay_meta.captured_at.slice(0, 10)} (
            {project.replay_meta.total_calls} calls ·{" "}
            {(
              project.replay_meta.total_tokens_in +
              project.replay_meta.total_tokens_out
            ).toLocaleString()}{" "}
            tokens · {(project.replay_meta.total_latency_ms / 1000).toFixed(1)}{" "}
            s) using synthetic interviews.
          </span>
          <button
            className="text-button"
            onClick={() => onNavigate("Settings")}
          >
            Inspect disclosure <ArrowRight size={13} />
          </button>
        </div>
      )}
      <div className="metric-grid">
        <Metric
          icon={Target}
          title="Registered hypotheses"
          value={`${project.hypotheses.length}`}
          sub={`${project.hypotheses.filter((h) => h.locked).length} sealed`}
          color="violet"
        />
        <Metric
          icon={MessageSquareText}
          title="Interviews analyzed"
          value={`${project.interviews.filter((i) => i.status === "complete").length}`}
          sub={`${project.interviews.length} stored · ${project.interviews.filter((i) => i.status === "processing" || i.status === "queued").length} in queue`}
          color="blue"
        />
        <Metric
          icon={ShieldCheck}
          title="Verified evidence"
          value={`${project.claims.length}`}
          sub={`${plural(project.interviews.reduce((n, i) => n + i.rejected_quotes, 0), "rejected quote proposal")}`}
          color="green"
        />
        <Metric
          icon={Gauge}
          title="Posterior mean"
          value={mean === null ? "—" : `${mean}%`}
          sub={
            mean === null
              ? "Insufficient evidence"
              : "95% intervals shown below"
          }
          color="amber"
        />
      </div>
      <div className="overview-grid">
        <section className="panel hypothesis-panel">
          <div className="panel-head">
            <div>
              <h2>Hypothesis health</h2>
              <p>Posterior support with reproducible 95% credible intervals</p>
            </div>
            <button
              className="text-button"
              onClick={() => onNavigate("Hypotheses")}
            >
              All hypotheses <ArrowRight size={14} />
            </button>
          </div>
          <div className="hypothesis-list">
            {project.hypotheses.length ? (
              project.hypotheses.map((h) => (
                <div className="hyp-row" key={h.id}>
                  <div className="hyp-icon">
                    <Target size={17} />
                  </div>
                  <div className="hyp-copy">
                    <div className="hyp-title-row">
                      <b>{h.statement}</b>
                      <span
                        className={cx(
                          "tag",
                          h.score.insufficient
                            ? "tag-amber"
                            : h.score.mean > 0.67
                              ? "tag-green"
                              : "tag-neutral",
                        )}
                      >
                        {h.score.insufficient
                          ? "Insufficient evidence"
                          : `${Math.round(h.score.mean * 100)}% posterior`}
                      </span>
                    </div>
                    <div className="hyp-meta">Expected: “{h.prediction}”</div>
                    <div className="progress-track">
                      <span
                        className="progress-fill fill-violet"
                        style={{ width: `${Math.round(h.score.mean * 100)}%` }}
                      />
                    </div>
                    <div className="hyp-foot">
                      <span>
                        Prior: {Math.round(h.confidence * 100)}% · 95% interval:{" "}
                        {Math.round(h.score.lower * 100)}–
                        {Math.round(h.score.upper * 100)}%
                        {h.score_excluding_disputed && (
                          <span className="sensitivity-note">
                            {" "}
                            · Excl. disputed:{" "}
                            {Math.round(h.score_excluding_disputed.mean * 100)}%
                          </span>
                        )}
                      </span>
                      <span>
                        {plural(h.score.evidence_count, "claim")} ·{" "}
                        {plural(h.score.interview_count, "unique interview")}
                      </span>
                    </div>
                  </div>
                  <button
                    className="icon-btn"
                    onClick={() => onNavigate("Evidence ledger")}
                    aria-label="Open related evidence"
                  >
                    <ArrowUpRight size={16} />
                  </button>
                </div>
              ))
            ) : (
              <Empty
                text="No hypotheses yet. Record a belief and prediction before you collect evidence."
                action="Register hypotheses"
                onClick={() => onNavigate("Hypotheses")}
              />
            )}
          </div>
          {contras.length > 0 && (
            <div className="sample-note">
              <Quote size={15} />
              <span>
                {pendingContras.length > 0
                  ? `${plural(pendingContras.length, "counter-signal")} still need founder review. They appear first in the ledger.`
                  : `All ${plural(contras.length, "counter-signal")} have been reviewed. The decision memo is unlocked.`}
              </span>
              <button
                onClick={() =>
                  onNavigate(
                    pendingContras.length > 0
                      ? "Evidence ledger"
                      : "Decision memo",
                  )
                }
              >
                {pendingContras.length > 0 ? "Review evidence" : "Open memo"}{" "}
                <ArrowRight size={14} />
              </button>
            </div>
          )}
        </section>
        <section className="panel activity-panel">
          <div className="panel-head">
            <div>
              <h2>Interview activity</h2>
              <p>Processing status and evidence quality</p>
            </div>
            <button
              className="icon-btn"
              onClick={() => onNavigate("Interviews")}
            >
              <ArrowUpRight size={16} />
            </button>
          </div>
          {project.interviews.length ? (
            <div className="activity-list">
              {project.interviews.slice(0, 5).map((i) => (
                <div className="activity-item" key={i.id}>
                  <div
                    className={cx(
                      "activity-icon",
                      i.status === "complete"
                        ? "activity-green"
                        : "activity-amber",
                    )}
                  >
                    <FileText size={15} />
                  </div>
                  <div className="activity-copy">
                    <b>{i.label}</b>
                    <span>
                      {i.status === "complete"
                        ? `${i.analysis_mode} · ${i.word_count} words · ${i.rejected_quotes} rejected`
                        : `${i.status} · ${i.malformed_lines} malformed lines`}
                    </span>
                  </div>
                  <time>{new Date(i.created_at).toLocaleDateString()}</time>
                </div>
              ))}
            </div>
          ) : (
            <Empty
              text="No transcripts have been added to this project."
              action="Add interview"
              onClick={() => onNavigate("Interviews")}
            />
          )}
          <button
            className="activity-link"
            onClick={() => onNavigate("Interviews")}
          >
            View interviews <ArrowRight size={14} />
          </button>
        </section>
      </div>
      <section className="panel bottom-panel">
        <div className="bottom-icon">
          <Lightbulb size={21} />
        </div>
        <div className="bottom-copy">
          <span className="section-overline">NEXT INTERVIEW FOCUS</span>
          <h2>
            {project.next_question?.hypothesis || "Add and seal a hypothesis."}
          </h2>
          <p>
            {project.next_question?.gap ||
              "Create a testable prediction to generate a targeted interview question."}
          </p>
              {project.next_question && (
                <div className="next-question">
                  "{project.next_question.question}"
                  <div style={{ marginTop: 6, fontSize: 11, opacity: 0.72 }}>
                    Source: {project.next_question.source} ·{" "}
                    {project.next_question.note}
                  </div>
                </div>
              )}
        </div>
        <button
          className="btn btn-secondary"
          onClick={() => onNavigate("Interviews")}
        >
          Open interview library <ArrowRight size={15} />
        </button>
      </section>
    </>
  );
}

function Hypotheses({
  project,
  hypothesis,
  setHypothesis,
  prediction,
  setPrediction,
  prior,
  setPrior,
  add,
  seal,
  busy,
}: {
  project: Project;
  hypothesis: string;
  setHypothesis: (s: string) => void;
  prediction: string;
  setPrediction: (s: string) => void;
  prior: string;
  setPrior: (s: string) => void;
  add: () => void;
  seal: () => void;
  busy: boolean;
}) {
  const unsealed = project.hypotheses.filter((h) => !h.locked);
  return (
    <>
      <section className="panel full-panel">
        <div className="panel-head">
          <div>
            <h2>Pre-register hypotheses</h2>
            <p>
              New predictions are immutable once sealed. Later additions create
              another entry in the linked SHA-256 chain.
            </p>
          </div>
          <span
            className={cx("tag", unsealed.length ? "tag-amber" : "tag-green")}
          >
            <Fingerprint size={13} />
            {unsealed.length
              ? `${unsealed.length} awaiting seal`
              : `${plural(project.seal_seq, "sealed entry", "sealed entries")}`}
          </span>
        </div>
        {project.hypotheses.map((h, i) => (
          <div className="hyp-edit" key={h.id}>
            <div className="number-badge">{String(i + 1).padStart(2, "0")}</div>
            <div className="hyp-fields">
              <b>{h.statement}</b>
              <span>Expected outcome: {h.prediction}</span>
              <span>
                Prior confidence: {Math.round(h.confidence * 100)}% ·{" "}
                {h.locked ? `Locked in entry ${h.sealed_seq}` : "Not sealed"}
              </span>
            </div>
            {h.locked && (
              <span className="tag tag-green">
                <LockKeyhole size={12} /> Locked
              </span>
            )}
          </div>
        ))}
        {unsealed.length > 0 && (
          <div className="seal-footer">
            <div>
              <b>Predictions must be sealed before you add evidence</b>
              <span>
                SHA-256 head:{" "}
                {project.seal_head
                  ? `${project.seal_head.slice(0, 24)}…`
                  : "First entry"}
              </span>
            </div>
            <button className="btn btn-primary" disabled={busy} onClick={seal}>
              <Fingerprint size={15} /> Seal {unsealed.length} prediction
              {unsealed.length === 1 ? "" : "s"}
            </button>
          </div>
        )}
        {project.sealed && unsealed.length === 0 && (
          <div
            className={cx(
              "seal-footer",
              !project.chain_status.verified && "chain-warn",
            )}
          >
            <div>
              <b>
                {project.chain_status.verified
                  ? `Hash chain verified · ${plural(project.seal_seq, "entry", "entries")}`
                  : `Hash chain verification failed · ${project.chain_status.reason}`}
              </b>
              <span>
                Current head: {project.seal_head.slice(0, 30)}… · recomputed
                from stored commits
              </span>
            </div>
            <span
              className={cx(
                "tag",
                project.chain_status.verified ? "tag-green" : "tag-amber",
              )}
            >
              {project.chain_status.verified ? (
                <>
                  <CheckCircle2 size={13} /> Verified
                </>
              ) : (
                <>
                  <ShieldAlert size={13} /> Mismatch
                </>
              )}
            </span>
          </div>
        )}
      </section>
      <section className="panel full-panel add-hyp-panel">
        <div className="panel-head">
          <div>
            <h2>Add a prediction</h2>
            <p>This becomes a new append-only chain entry after you seal it.</p>
          </div>
        </div>
        <div className="hyp-form">
          <label className="field-label">
            What do you believe?
            <textarea
              rows={2}
              maxLength={500}
              value={hypothesis}
              onChange={(e) => setHypothesis(e.target.value)}
              placeholder="Founders struggle to make time for customer interviews."
            />
          </label>
          <label className="field-label">
            What do you expect to hear or observe?
            <textarea
              rows={2}
              maxLength={500}
              value={prediction}
              onChange={(e) => setPrediction(e.target.value)}
              placeholder="Most founders will describe an inconsistent discovery habit."
            />
          </label>
          <div className="hyp-form-bottom">
            <label className="field-label">
              Prior confidence <span className="range-value">{prior}%</span>
              <input
                type="range"
                min="0"
                max="100"
                step="1"
                value={prior}
                onChange={(e) => setPrior(e.target.value)}
              />
            </label>
            <button
              className="btn btn-secondary"
              disabled={!hypothesis.trim() || !prediction.trim() || busy}
              onClick={add}
            >
              <Plus size={14} /> Add prediction
            </button>
          </div>
        </div>
      </section>
      <div className="formula-note">
        <BarChart3 size={16} />
        <span>
          Scores use a Beta-Binomial update. Commitment weighs 5, past behavior
          3, preference 1, and compliment 0.25. The interval uses a reproducible
          2,000-sample posterior draw.
        </span>
      </div>
    </>
  );
}

function Interviews({
  project,
  expanded,
  setExpanded,
  selected,
  onAdd,
  pendingJob,
  jobStatus,
}: {
  project: Project;
  expanded: string;
  setExpanded: (id: string) => void;
  selected: {
    interview: string;
    turn: number;
    quote: string;
    start?: number;
    end?: number;
  } | null;
  onAdd: () => void;
  pendingJob: { id: string; label: string } | null;
  jobStatus: string;
}) {
  return (
    <section className="panel full-panel">
      <div className="panel-head">
        <div>
          <h2>Interview library</h2>
          <p>
            Redacted transcripts are stored locally in the project database with
            their parsed turns.
          </p>
        </div>
        <button
          className="btn btn-primary"
          disabled={
            !project.sealed || project.hypotheses.some((h) => !h.locked)
          }
          onClick={onAdd}
        >
          <Upload size={15} /> Add interview
        </button>
      </div>
      {pendingJob && (
        <div className="pipeline-banner">
          <span className="spinner" />
          <div>
            <b>{pendingJob.label}</b>
            <small>
              Analysis stage: {jobStatus || "starting"} · the job resumes if the
              worker restarts
            </small>
          </div>
          <span className="tag tag-blue">PROCESSING</span>
        </div>
      )}
      {project.hypotheses.some((h) => !h.locked) && (
        <div className="gate-banner">
          <LockKeyhole size={17} />
          <span>
            <b>Seal your latest hypotheses first</b>
            <small>
              Interview upload stays locked while new predictions are unsealed.
            </small>
          </span>
        </div>
      )}
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>INTERVIEW</th>
              <th>ADDED</th>
              <th>STATUS</th>
              <th>CLAIMS</th>
              <th>WORDS</th>
              <th>REDACTIONS</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {project.interviews.map((i) => (
              <tr key={i.id}>
                <td>
                  <span className="file-cell">
                    <span className="file-icon">
                      <FileText size={16} />
                    </span>
                    <b>{i.label}</b>
                  </span>
                </td>
                <td>{time(i.created_at)}</td>
                <td>
                  <span
                    className={cx(
                      "table-status",
                      i.status !== "complete" && "status-pending",
                    )}
                  >
                    <span className="status-dot" />
                    {i.status}
                  </span>
                </td>
                <td>
                  {project.claims.filter((c) => c.interview_id === i.id).length}
                </td>
                <td>{i.word_count.toLocaleString()}</td>
                <td>{i.redaction_count}</td>
                <td>
                  <button
                    className="icon-btn"
                    onClick={() => setExpanded(expanded === i.id ? "" : i.id)}
                    aria-label="Open transcript"
                  >
                    <ArrowUpRight size={15} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {project.interviews.map(
        (i) =>
          expanded === i.id && (
            <div className="transcript-view" key={`transcript-${i.id}`}>
              <div className="transcript-head">
                <div>
                  <b>{i.label}</b>
                  <span>
                    {i.analysis_mode} · {i.malformed_lines} malformed lines ·{" "}
                    {i.rejected_quotes} unverifiable claims dropped
                  </span>
                </div>
                <button
                  className="icon-btn"
                  onClick={() => setExpanded("")}
                  aria-label="Close transcript"
                >
                  <X size={16} />
                </button>
              </div>
              {project.turns
                .filter((t) => t.interview_id === i.id)
                .map((t) => {
                  const match =
                    selected?.interview === i.id && selected.turn === t.idx;
                  const quote = match ? selected.quote : "";
                  const parts = quote
                    ? splitHighlight(
                        t.body,
                        quote,
                        match ? selected?.start : undefined,
                        match ? selected?.end : undefined,
                      )
                    : [{ text: t.body, mark: false }];
                  return (
                    <article
                      id={`turn-${i.id}-${t.idx}`}
                      className={cx(
                        "transcript-turn",
                        match && "turn-highlight",
                      )}
                      key={t.idx}
                    >
                      <span className="turn-index">
                        {String(t.idx).padStart(2, "0")}
                      </span>
                      <div>
                        <b>{t.speaker}</b>
                        <p>
                          {parts.map((p, n) =>
                            p.mark ? (
                              <mark key={n}>{p.text}</mark>
                            ) : (
                              <span key={n}>{p.text}</span>
                            ),
                          )}
                        </p>
                      </div>
                    </article>
                  );
                })}
            </div>
          ),
      )}
      {!project.interviews.length && (
        <Empty
          text="No interviews yet. Upload a consented transcript after sealing predictions."
          action="Add interview"
          disabled={!project.sealed || project.hypotheses.some((h) => !h.locked)}
          onClick={onAdd}
        />
      )}
      <div className="retention-note">
        <ShieldCheck size={15} /> Project data is deleted automatically after 30
        days. Delete earlier from Settings.
      </div>
    </section>
  );
}

function Ledger({
  claims,
  project,
  search,
  setSearch,
  filter,
  setFilter,
  onReview,
  onUndo,
  onDispute,
  onTranscript,
}: {
  claims: Claim[];
  project: Project;
  search: string;
  setSearch: (v: string) => void;
  filter: string;
  setFilter: (v: string) => void;
  onReview: (c: Claim) => void;
  onUndo: (c: Claim) => void;
  onDispute: (c: Claim) => void;
  onTranscript: (c: Claim) => void;
}) {
  const rejectedTotal = project.interviews.reduce(
    (n, i) => n + i.rejected_quotes,
    0,
  );
  const candidateTotal = project.claims.length + rejectedTotal;
  const matchRate = candidateTotal
    ? Math.round((100 * project.claims.length) / candidateTotal)
    : 100;
  return (
    <section className="panel ledger-panel">
      <div className="panel-head ledger-header">
        <div>
          <h2>Evidence ledger</h2>
          <p>
            {plural(project.claims.length, "verified claim")} · contradictions
            ranked first · quote match rate{" "}
            {candidateTotal ? `${matchRate}%` : "—"} (
            {plural(rejectedTotal, "proposal")} dropped)
          </p>
        </div>
        <div className="ledger-tools">
          <div className="searchbox">
            <Search size={15} />
            <input
              placeholder="Search evidence"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <button
            className="icon-btn"
            title="Clear search"
            onClick={() => setSearch("")}
          >
            <X size={15} />
          </button>
        </div>
      </div>
      <div className="filter-tabs">
        {(["All evidence", "Contradicts", "Supports", "Neutral"] as const).map(
          (f) => (
            <button
              key={f}
              className={filter === f ? "filter-active" : ""}
              onClick={() => setFilter(f)}
            >
              {f}
              <span>
                {f === "All evidence"
                  ? project.claims.length
                  : project.claims.filter((c) => c.direction === f).length}
              </span>
            </button>
          ),
        )}
      </div>
      {project.dropped_quotes.length > 0 && (
        <details className="dropped-panel" open>
          <summary>
            <AlertTriangle size={14} />{" "}
            {plural(
              project.dropped_quotes.length,
              "unverified quote proposal",
            )}{" "}
            dropped before scoring (never enters evidence)
          </summary>
          <div className="dropped-list">
            {project.dropped_quotes.map((d) => (
              <div className="dropped-item" key={d.id}>
                <blockquote>“{d.quote}”</blockquote>
                <small>
                  <b>{d.interview_label}</b>
                  {d.turn_idx ? ` · cited turn ${d.turn_idx}` : ""} — {d.reason}
                </small>
              </div>
            ))}
          </div>
        </details>
      )}
      <div className="evidence-list">
        {claims.length === 0 && (
          <div className="empty-evidence">
            No claims match this search. Try another filter or add an interview.
          </div>
        )}
        {claims.map((c) => (
          <article
            className={cx(
              "evidence-card",
              c.direction === "Contradicts" && "evidence-contradiction",
            )}
            key={c.id}
          >
            <div className="evidence-main">
              <div
                className={cx(
                  "direction-icon",
                  c.direction === "Contradicts"
                    ? "dir-amber"
                    : c.direction === "Supports"
                      ? "dir-green"
                      : "dir-neutral",
                )}
              >
                {c.direction === "Contradicts" ? (
                  <ArrowDown size={17} />
                ) : c.direction === "Supports" ? (
                  <ArrowUpRight size={17} />
                ) : (
                  <Activity size={16} />
                )}
              </div>
              <div className="evidence-content">
                <div className="evidence-label-row">
                  <span
                    className={cx(
                      "tag",
                      c.direction === "Contradicts"
                        ? "tag-amber"
                        : c.direction === "Supports"
                          ? "tag-green"
                          : "tag-neutral",
                    )}
                  >
                    {c.direction}
                  </span>
                  <span className="tag tag-neutral">{c.kind}</span>
                  <span className="weight-label">Weight {c.weight}×</span>
                  <span className="verified-label">
                    <CheckCircle2 size={13} /> Exact quote
                  </span>
                </div>
                <h3>{c.label}</h3>
                <blockquote onClick={() => onTranscript(c)}>
                  “{c.quote}”
                </blockquote>
                <div className="quote-source">
                  <span>{c.hypothesis}</span>
                  <span className="source-sep">·</span>
                  <span>
                    {c.interview_label} · turn {c.turn_idx}
                  </span>
                  <button onClick={() => onTranscript(c)}>
                    View source <ArrowUpRight size={12} />
                  </button>
                </div>
              </div>
              <div className="evidence-actions">
                {c.review === "accepted" ? (
                  <>
                    <span className="reviewed-badge">
                      <Check size={13} /> Accepted
                    </span>
                    <button
                      className="undo-link"
                      onClick={() => onUndo(c)}
                    >
                      Undo
                    </button>
                  </>
                ) : c.review === "disputed" ? (
                  <>
                    <span className="disputed-badge">Disputed</span>
                    <button
                      className="undo-link"
                      onClick={() => onUndo(c)}
                    >
                      Undo
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      className="icon-btn review-no"
                      title="Dispute with reason"
                      onClick={() => onDispute(c)}
                    >
                      <X size={16} />
                    </button>
                    <button
                      className="icon-btn review-yes"
                      title="Accept evidence"
                      onClick={() => onReview(c)}
                    >
                      <Check size={16} />
                    </button>
                  </>
                )}
              </div>
            </div>
            {c.review === "disputed" && (
              <div className="dispute-reason">Founder note: {c.reason}</div>
            )}
          </article>
        ))}
      </div>
      <div className="ledger-foot">
        <span>
          Showing {claims.length} of {project.claims.length} verified claims
        </span>
        <span>Review every contradiction to unlock the memo.</span>
      </div>
    </section>
  );
}

function Memo({
  project,
  canExport,
  pending,
  changeMind,
  setChangeMind,
  onSaveMind,
  onReview,
  onExport,
  onRunCritique,
  runningCritique,
  canRunCritique,
  onEvidence,
  onTurn,
}: {
  project: Project;
  canExport: boolean;
  pending: number;
  changeMind: string;
  setChangeMind: (v: string) => void;
  onSaveMind: () => void;
  onReview: () => void;
  onExport: () => void;
  onRunCritique: () => void;
  runningCritique: boolean;
  canRunCritique: boolean;
  onEvidence: (c: Claim) => void;
  onTurn: (id: string, turn: number) => void;
}) {
  const claims = project.claims;
  return (
    <section className={cx("panel memo-panel", !canExport && "memo-locked")}>
      <div className="memo-top">
        <div className="memo-doc-icon">
          <FileText size={20} />
        </div>
        <div>
          <span className="section-overline">DECISION MEMO</span>
          <h2>{project.name}</h2>
          <p>
            {plural(project.interviews.length, "interview")} ·{" "}
            {plural(project.dropped_quotes.length, "quote")} dropped · updated{" "}
            {time(project.updated_at)}
            {project.sealed &&
              ` · SHA-256 ${project.seal_head.slice(0, 12)}… (${project.chain_status.verified ? "verified" : "mismatch"})`}
          </p>
        </div>
        <div className="memo-actions">
          <button
            className="btn btn-secondary"
            disabled={!canExport}
            title={!canExport ? "Review every contradiction before printing" : ""}
            onClick={() => canExport && window.print()}
          >
            <FileText size={14} /> Print / save PDF
          </button>
          <button
            className="btn btn-primary"
            disabled={!canExport}
            onClick={onExport}
          >
            <ArrowDown size={15} /> Export Markdown
          </button>
        </div>
      </div>
      {!canExport && (
        <div className="print-locked-note">
          Export locked: {plural(pending, "contradiction")} still require
          founder review before this decision memo can be printed or exported.
        </div>
      )}
      {!canExport && (
        <div className="gate-banner">
          <LockKeyhole size={17} />
          <span>
            <b>
              {pending} contradiction{pending === 1 ? "" : "s"} require review
            </b>
            <small>
              Accept or dispute each contradiction with a written reason before
              export.
            </small>
          </span>
          <button className="text-button" onClick={onReview}>
            Review now <ArrowRight size={14} />
          </button>
        </div>
      )}
      <div className="memo-body">
        <span className="memo-kicker">
          CUSTOMER DISCOVERY · EVIDENCE SUMMARY
        </span>
        <h1>What the interviews support, and what remains uncertain.</h1>
        <p className="memo-lead">
          This memo reports the hypotheses, evidence weights, source quotes,
          founder review, and uncertainty intervals. It does not recommend a
          pivot or persistence.
        </p>
        <div className="memo-callout">
          <div>
            <span>VERIFIED CLAIMS</span>
            <b>{claims.length}</b>
            <span>INTERVIEWS</span>
            <b>{project.interviews.length}</b>
            <span>DROPPED QUOTES</span>
            <b>{project.dropped_quotes.length}</b>
          </div>
          <p>
            Every displayed quote passed exact transcript-turn verification.
            Sample size and credible intervals stay visible.
          </p>
        </div>
        <h3>What we set out to learn</h3>
        {project.hypotheses.map((h, i) => (
          <div className="memo-hyp" key={h.id}>
            <span className="memo-index">{String(i + 1).padStart(2, "0")}</span>
            <div>
              <b>{h.statement}</b>
              <p>
                Predicted: {h.prediction} · Prior:{" "}
                {Math.round(h.confidence * 100)}%
              </p>
              <p>
                Posterior mean: {Math.round(h.score.mean * 100)}%
                {h.score_excluding_disputed
                  ? ` (excl. disputed: ${Math.round(h.score_excluding_disputed.mean * 100)}%)`
                  : ""}{" "}
                · 95% interval {Math.round(h.score.lower * 100)}–
                {Math.round(h.score.upper * 100)}% ·{" "}
                {plural(h.score.evidence_count, "claim")} /{" "}
                {plural(h.score.interview_count, "unique interview")}
              </p>
            </div>
            <span
              className={cx(
                "tag",
                h.score.insufficient ? "tag-amber" : "tag-green",
              )}
            >
              {h.score.insufficient ? "Insufficient data" : "Evidence logged"}
            </span>
          </div>
        ))}
        <h3>Evidence and source quotes</h3>
        {claims.length ? (
          claims.map((c) => (
            <div className="memo-evidence" key={c.id}>
              <div className="memo-evidence-head">
                <span
                  className={cx(
                    "tag",
                    c.direction === "Contradicts"
                      ? "tag-amber"
                      : c.direction === "Supports"
                        ? "tag-green"
                        : "tag-neutral",
                  )}
                >
                  {c.direction} · {c.kind} · {c.weight}×
                </span>
                <span>
                  {c.interview_label} · turn {c.turn_idx}
                </span>
              </div>
              <b>{c.hypothesis}</b>
              <blockquote className="memo-quote">
                “{c.quote}”
                <small>
                  Founder review: {c.review}
                  {c.reason ? ` · ${c.reason}` : ""}
                </small>
              </blockquote>
              <button
                className="memo-source-link"
                onClick={() => onEvidence(c)}
              >
                <ArrowUpRight size={12} /> Open highlighted source turn
              </button>
            </div>
          ))
        ) : (
          <p>No verified evidence has been added.</p>
        )}
        <div className="critique-card">
          <div className="critique-head">
            <div>
              <span className="section-overline">
                SECOND-PASS CRITIC AGENT · OPENAI/GPT-OSS-120B
              </span>
              <h3 style={{ margin: "4px 0 0" }}>Devil’s-advocate critique</h3>
            </div>
            <button
              className="btn btn-secondary"
              disabled={!canRunCritique || !claims.length || runningCritique}
              title={
                !canRunCritique
                  ? "Add a free-tier Groq key in Settings (or configure server GROQ_API_KEY)"
                  : ""
              }
              onClick={onRunCritique}
            >
              <ShieldAlert size={14} />{" "}
              {runningCritique
                ? "Running critic…"
                : project.critique
                  ? "Re-run critic (live)"
                  : "Run critic (gpt-oss-120b)"}
            </button>
          </div>
          {project.critique ? (
            <div className="critique-grid">
              <small style={{ color: "#726d61" }}>
                {project.critique.mode} · sees verified quotes &amp; sealed
                priors only (never raw transcripts).
              </small>
              <div className="critique-block">
                <b>Strongest counter-case</b>
                <p>{project.critique.strongest_countercase}</p>
              </div>
              <div className="critique-block">
                <b>Competing explanation</b>
                <p>{project.critique.competing_explanation}</p>
              </div>
              <div className="critique-block">
                <b>Fragile assumptions</b>
                <ul>
                  {project.critique.fragile_assumptions.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
              <div className="critique-block">
                <b>Disconfirming experiment</b>
                <p>{project.critique.disconfirming_experiment}</p>
              </div>
              <div className="critique-block">
                <b>Suggested next-interview question</b>
                <p>“{project.critique.next_question}”</p>
              </div>
            </div>
          ) : (
            <p style={{ margin: 0, fontSize: 13.5, color: "#5f5b51" }}>
              Run the second-pass critic agent (
              <code>openai/gpt-oss-120b</code>) to argue against your
              highest-confidence hypothesis using only transcript-verified
              quotes and your bias audit.
            </p>
          )}
        </div>
        <h3>Founder interview audit</h3>
        <p>
          Founder word ratio estimate: {project.bias_audit.founder_word_ratio}%.
          These deterministic flags are prompts for review, not findings about
          intent.
        </p>
        <div className="bias-flags">
          {[
            ...project.bias_audit.leading_turns.map((t) => ({
              ...t,
              type: "Leading question",
            })),
            ...project.bias_audit.pitch_turns.map((t) => ({
              ...t,
              type: "Product pitch",
            })),
          ].length ? (
            [
              ...project.bias_audit.leading_turns.map((t) => ({
                ...t,
                type: "Leading question",
              })),
              ...project.bias_audit.pitch_turns.map((t) => ({
                ...t,
                type: "Product pitch",
              })),
            ].map((flag, i) => (
              <button
                key={i}
                onClick={() => onTurn(flag.interview_id, flag.turn_idx)}
              >
                <span>{flag.type}</span>
                <b>
                  {flag.label} &middot; turn {flag.turn_idx}
                </b>
                <ArrowUpRight size={13} />
              </button>
            ))
          ) : (
            <span className="bias-none">
              No leading-question or product-pitch turns were flagged.
            </span>
          )}
        </div>
        <h3>What would change my mind</h3>
        <p>
          Write the specific, observable result that would change the current
          view.
        </p>
        <textarea
          className="change-mind-input"
          rows={4}
          maxLength={2000}
          value={changeMind}
          onChange={(e) => setChangeMind(e.target.value)}
          placeholder="If three recent interviews show that..."
        />
        <button className="btn btn-secondary save-mind" onClick={onSaveMind}>
          <Check size={14} /> Save founder note
        </button>
        <div className="memo-endnote">
          <ShieldCheck size={15} /> Evidence classification is rule or model
          generated and requires founder review. Small samples have broad
          uncertainty. The tool does not assess whether an interviewee told the
          truth and is not intended for legal, medical, or hiring decisions.
        </div>
      </div>
    </section>
  );
}

function Settings({
  project,
  apiKey,
  setApiKey,
  freeTierConfirmed,
  setFreeTierConfirmed,
  selectedModel,
  setSelectedModel,
  serverGroqConfigured,
  onDelete,
}: {
  project: Project;
  apiKey: string;
  setApiKey: (s: string) => void;
  freeTierConfirmed: boolean;
  setFreeTierConfirmed: (v: boolean) => void;
  selectedModel: ModelId;
  setSelectedModel: (m: ModelId) => void;
  serverGroqConfigured: boolean;
  onDelete: () => void;
}) {
  const [audit, setAudit] = useState<
      | { actor: string; action: string; detail: string; created_at: string }[]
      | null
    >(null),
    [calls, setCalls] = useState<LlmCall[] | null>(null),
    [error, setError] = useState("");
  const loadAudit = useCallback(async () => {
    try {
      setError("");
      setAudit((await api.audit(project.id)).events);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load audit events.");
    }
  }, [project.id]);
  const loadCalls = useCallback(async () => {
    try {
      setError("");
      const data = await api.disclosure(project.id);
      setCalls(data.calls);
      return data.calls;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load model usage.");
      return [];
    }
  }, [project.id]);
  useEffect(() => {
    void loadCalls();
  }, [loadCalls]);
  const downloadDisclosure = async () => {
    const latestCalls = calls === null ? await loadCalls() : calls;
    const grouped = new Map<
      string,
      {
        provider: string;
        model: string;
        role: string;
        count: number;
        tokensIn: number;
        tokensOut: number;
        latency: number;
      }
    >();
    for (const c of latestCalls) {
      const k = `${c.provider}|${c.model}|${c.role}`;
      const cur = grouped.get(k) || {
        provider: c.provider,
        model: c.model,
        role: c.role,
        count: 0,
        tokensIn: 0,
        tokensOut: 0,
        latency: 0,
      };
      cur.count++;
      cur.tokensIn += c.tokens_in;
      cur.tokensOut += c.tokens_out;
      cur.latency += c.latency_ms;
      grouped.set(k, cur);
    }
    const replaySection =
      project.is_sample && project.replay_meta
        ? [
            "## Recorded sample replay provenance",
            `- Captured: ${project.replay_meta.captured_at}`,
            `- Provider: ${project.replay_meta.provider}`,
            `- Extractor: ${project.replay_meta.extractor_model}`,
            `- Critic: ${project.replay_meta.critic_model}`,
            `- Recorded calls: ${project.replay_meta.total_calls} (${project.replay_meta.total_tokens_in} in / ${project.replay_meta.total_tokens_out} out tokens, ${project.replay_meta.total_latency_ms} ms total)`,
            "- Live calls incurred when opening the sample: 0 ($0.00).",
            "",
          ]
        : [];
    const lines = [
      "# Plumbline AI Disclosure",
      "",
      `Project: ${project.name}`,
      "",
      ...replaySection,
      "## Live runtime model use",
      "",
      grouped.size
        ? [...grouped.values()]
            .map(
              (g) =>
                `- **${g.provider} · \`${g.model}\`** (${g.role}) — ${g.count} call(s), ${g.tokensIn} input tokens, ${g.tokensOut} output tokens, ${g.latency} ms total, free tier ($0.00)`,
            )
            .join("\n")
        : "- No live remote model calls have been recorded for this project yet (0 tokens, $0.00).",
      "",
      "## Build disclosure",
      "The initial PRD was drafted with Claude; code and documentation were produced with AI coding-agent assistance under team review. Runtime inference uses only the allowlisted open-weight models on Groq’s free tier (or local deterministic rules).",
      "",
    ];
    const blob = new Blob([lines.join("\n")], {
        type: "text/markdown;charset=utf-8",
      }),
      href = URL.createObjectURL(blob),
      link = document.createElement("a");
    link.href = href;
    link.download = "plumbline-ai-disclosure.md";
    link.click();
    URL.revokeObjectURL(href);
  };
  return (
    <div className="settings-grid">
      <section className="panel full-panel">
        <div className="panel-head">
          <div>
            <h2>Model provider</h2>
            <p>
              Allowlisted open-weight models only (
              <code>openai/gpt-oss-20b</code> extractor and{" "}
              <code>openai/gpt-oss-120b</code> critic) via Groq’s free tier
              ($0.00), or local deterministic rules.
            </p>
          </div>
          <span
            className={cx(
              "tag",
              apiKey.trim() || serverGroqConfigured
                ? "tag-green"
                : "tag-neutral",
            )}
          >
            {apiKey.trim()
              ? "BYOK KEY IN MEMORY"
              : serverGroqConfigured
                ? "SERVER FREE TIER READY"
                : "LOCAL RULES"}
          </span>
        </div>
        <label className="field-label">
          Default extractor model
          <select
            className="field-select"
            value={selectedModel}
            onChange={(e) => setSelectedModel(e.target.value as ModelId)}
          >
            <option value="openai/gpt-oss-20b">
              openai/gpt-oss-20b (fast, lower TPM footprint)
            </option>
            <option value="openai/gpt-oss-120b">
              openai/gpt-oss-120b (larger open-weight extractor)
            </option>
          </select>
        </label>
        <label className="field-label">
          Optional BYOK Groq API key
          <input
            type="password"
            autoComplete="off"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder="Paste a free-tier key to use open-weight GPT-OSS"
          />
          <small>
            {serverGroqConfigured
              ? "This deployment already exposes a rate-limited free-tier Groq key ($0.00). Add your own key only if you hit the shared demo cap."
              : "When set, redacted transcripts go to Groq for structured extraction. Keys stay in browser and request memory only."}
          </small>
        </label>
        {apiKey.trim() && (
          <label className="consent-row">
            <input
              type="checkbox"
              checked={freeTierConfirmed}
              onChange={(e) => setFreeTierConfirmed(e.target.checked)}
            />
            <span>
              I confirm this Groq key uses a free-tier allocation with billing
              disabled.
            </span>
          </label>
        )}
        <div className="privacy-card setting-explainer">
          <ShieldCheck size={17} />
          <div>
            <b>Data path</b>
            <small>
              Transcript - deterministic redaction - SQLite - local rules or
              optional Groq extraction - quote verifier - founder review.
            </small>
          </div>
        </div>
        <div className="settings-actions">
          <button className="btn btn-secondary" onClick={() => setApiKey("")}>
            Clear in-memory key
          </button>
          <span>Selected key is not persisted after refresh.</span>
        </div>
      </section>
      <section className="panel full-panel">
        <div className="panel-head">
          <div>
            <h2>Retention and ownership</h2>
            <p>
              Projects are scoped to a random, HttpOnly guest-session cookie.
            </p>
          </div>
        </div>
        <div className="setting-row">
          <span>Automatic deletion</span>
          <b>{new Date(project.retention_until).toLocaleDateString()}</b>
        </div>
        <div className="setting-row">
          <span>Stored content</span>
          <b>Redacted transcript text and parsed turns</b>
        </div>
        <div className="settings-actions">
          <button
            className="btn btn-secondary"
            onClick={() => void loadAudit()}
          >
            <Clock3 size={14} />{" "}
            {audit ? "Refresh audit" : "View audit activity"}
          </button>
          <button
            className="btn btn-secondary"
            onClick={() => void loadCalls()}
          >
            <Activity size={14} />{" "}
            {calls ? "Refresh model usage" : "Load model usage"}
          </button>
          <button
            className="btn btn-secondary"
            onClick={() => void downloadDisclosure()}
          >
            <FileText size={14} /> Download AI disclosure
          </button>
        </div>
        {error && <div className="notice-banner">{error}</div>}
        {audit && (
          <div className="settings-data">
            <h3>Audit activity</h3>
            {audit.length ? (
              audit.map((e, i) => (
                <div className="setting-row" key={i}>
                  <span>
                    {e.action.replace(/_/g, " ")} · {e.actor}
                    {e.detail ? ` — ${e.detail}` : ""}
                  </span>
                  <b>{time(e.created_at)}</b>
                </div>
              ))
            ) : (
              <p>No audit events.</p>
            )}
          </div>
        )}
        {project.is_sample && project.replay_meta && (
          <div className="settings-data">
            <h3>Recorded sample replay provenance</h3>
            <p style={{ fontSize: 13, color: "#5f5b51" }}>
              Captured {time(project.replay_meta.captured_at)} on{" "}
              {project.replay_meta.provider}. Extractor:{" "}
              <code>{project.replay_meta.extractor_model}</code> · Critic:{" "}
              <code>{project.replay_meta.critic_model}</code> ·{" "}
              {project.replay_meta.total_calls} calls ·{" "}
              {project.replay_meta.total_tokens_in.toLocaleString()} in /{" "}
              {project.replay_meta.total_tokens_out.toLocaleString()} out tokens
              · {(project.replay_meta.total_latency_ms / 1000).toFixed(2)} s
              total · <b>$0.00</b>. Opening the sample incurs 0 live calls.
            </p>
          </div>
        )}
        {calls && (
          <div className="settings-data">
            <h3>Live model calls and tokens</h3>
            {calls.length ? (
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>PROVIDER</th>
                      <th>MODEL</th>
                      <th>ROLE</th>
                      <th>IN / OUT TOKENS</th>
                      <th>LATENCY</th>
                      <th>DATE</th>
                    </tr>
                  </thead>
                  <tbody>
                    {calls.map((call, i) => (
                      <tr key={i}>
                        <td>{call.provider}</td>
                        <td>{call.model}</td>
                        <td>{call.role}</td>
                        <td>
                          {call.tokens_in.toLocaleString()} /{" "}
                          {call.tokens_out.toLocaleString()}
                        </td>
                        <td>{call.latency_ms} ms</td>
                        <td>{time(call.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p>
                No live hosted model calls yet for this project (0 tokens,
                $0.00).
              </p>
            )}
          </div>
        )}
      </section>
      <section className="panel full-panel danger-panel">
        <div className="panel-head">
          <div>
            <h2>Delete project</h2>
            <p>
              Permanently delete this project and all linked transcripts, turns,
              claims, and audit data.
            </p>
          </div>
          <Trash2 size={18} />
        </div>
        <button className="btn btn-danger" onClick={onDelete}>
          <Trash2 size={14} /> Delete {project.name}
        </button>
      </section>
    </div>
  );
}
function Metric({
  icon: Icon,
  title,
  value,
  sub,
  color,
}: {
  icon: any;
  title: string;
  value: string;
  sub: string;
  color: string;
}) {
  return (
    <div className="metric-card">
      <div className={`metric-icon metric-${color}`}>
        <Icon size={17} />
      </div>
      <span className="metric-title">{title}</span>
      <b className="metric-value">{value}</b>
      <span className="metric-sub">
        <span /> {sub}
      </span>
    </div>
  );
}
function Empty({
  text,
  action,
  onClick,
  disabled = false,
}: {
  text: string;
  action: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <div className="empty-inline">
      <p>{text}</p>
      <button className="text-button" disabled={disabled} onClick={onClick}>
        {action} <ArrowRight size={13} />
      </button>
    </div>
  );
}
function Modal({
  title,
  subtitle,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  subtitle: string;
  onClose: () => void;
  children: any;
  wide?: boolean;
}) {
  return (
    <div
      className="modal-scrim"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={cx("modal", wide && "modal-wide")}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="modal-head">
          <div>
            <span className="section-overline">PLUMBLINE WORKSPACE</span>
            <h2>{title}</h2>
            <p>{subtitle}</p>
          </div>
          <button
            className="icon-btn"
            onClick={onClose}
            aria-label="Close dialog"
          >
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
function HowCard({
  n,
  icon: Icon,
  title,
  text,
}: {
  n: string;
  icon: any;
  title: string;
  text: string;
}) {
  return (
    <div className="how-card">
      <div className="how-card-top">
        <span className="how-number">{n}</span>
        <span className="how-icon">
          <Icon size={19} />
        </span>
      </div>
      <h3>{title}</h3>
      <p>{text}</p>
    </div>
  );
}
function ProofItem({
  icon: Icon,
  title,
  text,
}: {
  icon: any;
  title: string;
  text: string;
}) {
  return (
    <div className="proof-item">
      <span>
        <Icon size={16} />
      </span>
      <div>
        <b>{title}</b>
        <small>{text}</small>
      </div>
    </div>
  );
}
function splitHighlight(
  body: string,
  quote: string,
  start?: number,
  end?: number,
) {
  if (
    typeof start === "number" &&
    typeof end === "number" &&
    start >= 0 &&
    end <= body.length &&
    end > start
  ) {
    return [
      { text: body.slice(0, start), mark: false },
      { text: body.slice(start, end), mark: true },
      { text: body.slice(end), mark: false },
    ].filter((p) => p.text);
  }
  const index = body.indexOf(quote);
  if (index < 0) return [{ text: body, mark: false }];
  return [
    { text: body.slice(0, index), mark: false },
    { text: body.slice(index, index + quote.length), mark: true },
    { text: body.slice(index + quote.length), mark: false },
  ].filter((p) => p.text);
}
export default App;
