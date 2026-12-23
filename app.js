const canvas = document.getElementById("canvas");
const context = canvas.getContext("2d");
const status = document.getElementById("status");
const pointCount = document.getElementById("pointCount");
const distance = document.getElementById("distance");
const stepButtons = [...document.querySelectorAll(".step-button")];
const toolButtons = {
  add: document.getElementById("addBtn"),
  delete: document.getElementById("deleteBtn"),
  move: document.getElementById("moveBtn"),
};
const colors = {
  blue: "#2563eb",
  purple: "#7c3aed",
  orange: "#f97316",
  green: "#16803c",
};

let points = [];
let result = null;
let step = -1;
let tool = "add";
let dragging = -1;
let requestVersion = 0;
let solveTimer;
let shortcutTimer;
let shortcutFrame = 0;
let animationVersion = 0;

function setTool(nextTool) {
  tool = nextTool;
  for (const [name, button] of Object.entries(toolButtons)) {
    button.classList.toggle("active", name === tool);
  }
  canvas.style.cursor = tool === "move" ? "grab" : "crosshair";
}

function setStep(nextStep) {
  clearTimeout(shortcutTimer);
  animationVersion += 1;
  step = nextStep;
  stepButtons.forEach((button, index) => {
    button.classList.toggle("active", index === step);
  });
  document.getElementById("prevStepBtn").disabled = !result || step <= 0;
  document.getElementById("nextStepBtn").disabled = !result || step >= 4;
  if (result) {
    const labels = ["Minimum spanning tree", "Odd vertices and matching", "Euler tour", "Shortcut tour", "Improved tour"];
    status.textContent = labels[step];
    const stepDistances = result.steps.distances;
    const value = step === 2 ? stepDistances.euler : step === 3 ? stepDistances.shortcut : step === 4 ? stepDistances.final : null;
    distance.textContent = step === 3 || value == null ? "-" : value.toFixed(1);
  }
  if (step === 3) {
    startShortcutAnimation();
    return;
  }
  draw();
}

function resize() {
  const bounds = canvas.getBoundingClientRect();
  const scale = window.devicePixelRatio || 1;
  canvas.width = Math.round(bounds.width * scale);
  canvas.height = Math.round(bounds.height * scale);
  context.setTransform(scale, 0, 0, scale, 0, 0);
  draw();
}

function drawPath(indices, color, closed = false, width = 2) {
  if (indices.length < 2) return;
  context.beginPath();
  context.moveTo(points[indices[0]].x, points[indices[0]].y);
  for (const index of indices.slice(1)) context.lineTo(points[index].x, points[index].y);
  if (closed) context.closePath();
  context.strokeStyle = color;
  context.lineWidth = width;
  context.stroke();
}

function drawEdges(edges, color, width = 2) {
  for (const [start, end] of edges) drawPath([start, end], color, false, width);
}

function eulerTraversals(indices) {
  const totals = new Map();
  for (let i = 0; i < indices.length - 1; i += 1) {
    const start = Math.min(indices[i], indices[i + 1]);
    const end = Math.max(indices[i], indices[i + 1]);
    const key = `${start}:${end}`;
    totals.set(key, (totals.get(key) || 0) + 1);
  }

  const visits = new Map();
  return indices.slice(0, -1).map((start, index) => {
    const end = indices[index + 1];
    const key = `${Math.min(start, end)}:${Math.max(start, end)}`;
    const visit = visits.get(key) || 0;
    visits.set(key, visit + 1);
    return { start, end, side: totals.get(key) > 1 ? (visit % 2 ? 1 : -1) : 0 };
  });
}

function drawEulerTraversal(traversal, color, order = null) {
  const { start, end, side } = traversal;
  const a = points[start];
  const b = points[end];
  const canonicalA = points[Math.min(start, end)];
  const canonicalB = points[Math.max(start, end)];
  const canonicalDx = canonicalB.x - canonicalA.x;
  const canonicalDy = canonicalB.y - canonicalA.y;
  const length = Math.hypot(canonicalDx, canonicalDy);
  context.strokeStyle = color;
  context.lineWidth = order == null ? 1.5 : 2.5;
  if (length === 0) {
    context.beginPath();
    context.arc(a.x + 14, a.y, 14, 0, Math.PI * 2);
    context.stroke();
    return;
  }

  const normalX = -canonicalDy / length;
  const normalY = canonicalDx / length;
  const bulge = Math.min(40, Math.max(18, length * 0.22));
  const controlX = (a.x + b.x) / 2 + side * normalX * bulge;
  const controlY = (a.y + b.y) / 2 + side * normalY * bulge;
  context.beginPath();
  context.moveTo(a.x, a.y);
  context.quadraticCurveTo(controlX, controlY, b.x, b.y);
  context.stroke();
  if (order == null) return;

  const t = 0.64;
  const x = (1 - t) ** 2 * a.x + 2 * (1 - t) * t * controlX + t ** 2 * b.x;
  const y = (1 - t) ** 2 * a.y + 2 * (1 - t) * t * controlY + t ** 2 * b.y;
  const tx = (1 - t) * (controlX - a.x) + t * (b.x - controlX);
  const ty = (1 - t) * (controlY - a.y) + t * (b.y - controlY);
  const tangentLength = Math.hypot(tx, ty);
  const ux = tx / tangentLength;
  const uy = ty / tangentLength;
  context.fillStyle = color;
  context.beginPath();
  context.moveTo(x + ux * 8, y + uy * 8);
  context.lineTo(x - ux * 5 - uy * 5, y - uy * 5 + ux * 5);
  context.lineTo(x - ux * 5 + uy * 5, y - uy * 5 - ux * 5);
  context.closePath();
  context.fill();

  const labelX = (a.x + 2 * controlX + b.x) / 4 + normalX * (side || 1) * 13;
  const labelY = (a.y + 2 * controlY + b.y) / 4 + normalY * (side || 1) * 13;
  context.beginPath();
  context.arc(labelX, labelY, 11, 0, Math.PI * 2);
  context.fillStyle = "white";
  context.fill();
  context.strokeStyle = color;
  context.lineWidth = 1.5;
  context.stroke();
  context.fillStyle = color;
  context.font = "bold 11px system-ui, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(String(order), labelX, labelY);
  context.textAlign = "start";
  context.textBaseline = "alphabetic";
}

function drawEulerPath(indices) {
  eulerTraversals(indices).forEach((traversal, index) => {
    drawEulerTraversal(traversal, colors.purple, index + 1);
  });
}

function shortcutProgress() {
  const path = result.steps.eulerPath;
  const seen = new Set();
  const kept = [];
  for (const vertex of path.slice(0, shortcutFrame + 1)) {
    if (!seen.has(vertex)) {
      seen.add(vertex);
      kept.push(vertex);
    }
  }
  return kept;
}

function updateShortcutStatus() {
  const path = result.steps.eulerPath;
  const vertex = path[shortcutFrame];
  const kept = shortcutProgress();
  const repeated = path.indexOf(vertex) !== shortcutFrame;
  const done = shortcutFrame === path.length - 1;
  if (done) {
    status.textContent = `Shortcut complete: ${kept.length} points, ${path.length - kept.length} repeated visits skipped.`;
    distance.textContent = result.steps.distances.shortcut.toFixed(1);
  } else if (repeated) {
    status.textContent = `Skipped point ${vertex + 1}: already visited.`;
  } else {
    status.textContent = `Kept point ${vertex + 1} (${kept.length} of ${points.length}).`;
  }
}

function startShortcutAnimation() {
  shortcutFrame = 0;
  const version = animationVersion;
  updateShortcutStatus();
  draw();
  const path = result.steps.eulerPath;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || path.length <= 1) {
    shortcutFrame = path.length - 1;
    updateShortcutStatus();
    draw();
    return;
  }
  const advance = () => {
    if (version !== animationVersion || step !== 3) return;
    shortcutFrame += 1;
    updateShortcutStatus();
    draw();
    if (shortcutFrame < path.length - 1) {
      shortcutTimer = setTimeout(advance, 480);
    }
  };
  shortcutTimer = setTimeout(advance, 480);
}

function draw() {
  const { width, height } = canvas.getBoundingClientRect();
  context.clearRect(0, 0, width, height);
  if (result && step >= 0) {
    const details = result.steps;
    if (step <= 1) drawEdges(details.mstEdges, colors.blue);
    if (step === 1) drawEdges(details.matchingEdges, colors.orange, 3);
    if (step === 2) drawEulerPath(details.eulerPath);
    if (step === 3) {
      const traversals = eulerTraversals(details.eulerPath);
      traversals.forEach(traversal => drawEulerTraversal(traversal, "#c6b8e5"));
      const kept = shortcutProgress();
      drawPath(kept, colors.orange, shortcutFrame === details.eulerPath.length - 1, 3);
      if (shortcutFrame > 0) {
        drawEulerTraversal(traversals[shortcutFrame - 1], colors.purple, shortcutFrame);
      }
    }
    if (step === 4) {
      const remaining = new Set(points.map((_, index) => index));
      const order = result.tour.map(point => {
        const index = [...remaining].find(i => points[i].x === point.x && points[i].y === point.y);
        remaining.delete(index);
        return index;
      });
      drawPath(order, colors.green, true, 3);
    }
  }
  points.forEach((point, index) => {
    const odd = result && step === 1 && result.steps.oddVertices.includes(index);
    context.beginPath();
    context.arc(point.x, point.y, odd ? 8 : 7, 0, Math.PI * 2);
    context.fillStyle = odd ? colors.orange : colors.blue;
    context.fill();
    context.strokeStyle = "white";
    context.lineWidth = 2;
    context.stroke();
    context.fillStyle = "#202124";
    context.font = "12px system-ui, sans-serif";
    context.fillText(String(index + 1), point.x + 10, point.y - 8);
  });
  if (result && step === 3) {
    const vertex = result.steps.eulerPath[shortcutFrame];
    const point = points[vertex];
    context.beginPath();
    context.arc(point.x, point.y, 13, 0, Math.PI * 2);
    context.strokeStyle = result.steps.eulerPath.indexOf(vertex) === shortcutFrame ? colors.orange : colors.red;
    context.lineWidth = 3;
    context.stroke();
  }
}

function scheduleSolve() {
  clearTimeout(solveTimer);
  clearTimeout(shortcutTimer);
  animationVersion += 1;
  requestVersion += 1;
  result = null;
  step = -1;
  pointCount.textContent = String(points.length);
  distance.textContent = "-";
  stepButtons.forEach(button => {
    button.disabled = true;
    button.classList.remove("active");
  });
  document.getElementById("prevStepBtn").disabled = true;
  document.getElementById("nextStepBtn").disabled = true;
  if (!points.length) {
    status.textContent = "Add points, then choose a Christofides step.";
    draw();
    return;
  }
  status.textContent = "Calculating tour…";
  draw();
  const version = requestVersion;
  solveTimer = setTimeout(async () => {
    try {
      const response = await fetch("/tour", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ points }),
      });
      const data = await response.json();
      if (version !== requestVersion) return;
      if (!response.ok) throw new Error(data.error || "Could not calculate the tour");
      result = data;
      stepButtons.forEach(button => button.disabled = false);
      setStep(0);
    } catch (error) {
      if (version === requestVersion) status.textContent = error.message;
    }
  }, 120);
}

function canvasPosition(event) {
  const rect = canvas.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

function nearestPoint(position) {
  let nearest = -1;
  let nearestDistance = 18;
  points.forEach((point, index) => {
    const candidate = Math.hypot(point.x - position.x, point.y - position.y);
    if (candidate < nearestDistance) {
      nearest = index;
      nearestDistance = candidate;
    }
  });
  return nearest;
}

canvas.addEventListener("pointerdown", event => {
  const position = canvasPosition(event);
  const nearest = nearestPoint(position);
  if (tool === "add") {
    if (points.length >= 16) {
      status.textContent = "This demo supports up to 16 points.";
      return;
    }
    points.push(position);
    scheduleSolve();
  } else if (tool === "delete" && nearest !== -1) {
    points.splice(nearest, 1);
    scheduleSolve();
  } else if (tool === "move" && nearest !== -1) {
    dragging = nearest;
    canvas.setPointerCapture(event.pointerId);
    canvas.style.cursor = "grabbing";
  }
});

canvas.addEventListener("pointermove", event => {
  if (dragging === -1) return;
  points[dragging] = canvasPosition(event);
  draw();
});

function finishDrag() {
  if (dragging === -1) return;
  dragging = -1;
  canvas.style.cursor = "grab";
  scheduleSolve();
}
canvas.addEventListener("pointerup", finishDrag);
canvas.addEventListener("pointercancel", finishDrag);

for (const [name, button] of Object.entries(toolButtons)) {
  button.addEventListener("click", () => setTool(name));
}
document.getElementById("clearBtn").addEventListener("click", () => {
  points = [];
  scheduleSolve();
});
stepButtons.forEach((button, index) => button.addEventListener("click", () => setStep(index)));
document.getElementById("prevStepBtn").addEventListener("click", () => setStep(step - 1));
document.getElementById("nextStepBtn").addEventListener("click", () => setStep(step + 1));
window.addEventListener("resize", resize);
resize();
