const exercises = new Set(["exercise-open", "exercise-wave", "exercise-tap"]);

export function exerciseSource(id: string) {
  return exercises.has(id) ? "/exercises/" + id + ".mp4" : null;
}
