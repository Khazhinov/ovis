import { readFile, realpath, stat } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import type { Workspace } from "../wire/v1.ts";
import { type Found, OfWorkspaces } from "./runtime.ts";

/** A checkout as git's own files tell it: `top` is its own folder, and `git` that of its HEAD, which the file `.git` in it may have `named`. They are read in less than a millisecond, and git need not be started. */
interface Checkout { top: string; git: string; named: string | null; repo: NonNullable<Workspace["repo"]> }

/** What is known of a workspace: its checkout, what HEAD says there, and in which folder that was looked for last, which may be the checkout that the runtime has `told`. */
interface Known { folder?: string; told?: boolean; checkout: Checkout | null; head: string | null; /** Nothing is asked again before it has answered. */ reading?: Promise<void> | undefined }

/** A folder that answers slower, on a disk that is gone say, must not hold up the list. */
const LIMIT_MS = 500;

/** Which repository each workspace is in, and on which branch. */
export class Repos {
  #known = new OfWorkspaces<Known>();

  /** `panes`: those of the runtime, by whose terminals it is seen whether an id is another workspace's by now. */
  async place(workspaces: readonly Workspace[], panes: readonly Pick<Found, "id" | "term" | "made">[] = []): Promise<Workspace[]> {
    const all = this.#known.all(workspaces, panes, () => ({ checkout: null, head: null }));
    for (const [at, known] of all.entries()) {
      const { folder, repo } = workspaces[at]!;
      if (folder) known.reading ??= this.#read(known, folder, repo !== undefined).finally(() => { known.reading = undefined; });
    }
    const late = Promise.withResolvers<void>(), timer = setTimeout(late.resolve, LIMIT_MS);
    await Promise.race([Promise.all(all.flatMap(({ reading }) => reading ?? [])), late.promise]);
    clearTimeout(timer);
    // git's word comes before the runtime's, so that one repository has one id
    return workspaces.map(({ worktrees, ...workspace }, at) => {
      const { checkout: own, head } = all[at]!, found = own?.repo, repo = workspace.repo ? { ...found ?? workspace.repo, told: true as const } : found, checkout = workspace.checkout ?? own?.top;
      // the runtime said the most it does there
      const can = !worktrees || !repo ? {} : !repo.linked ? { worktrees: "starts" as const } : worktrees === "deletes" && checkout ? { worktrees, checkout } : {};
      const branch = head === null ? undefined : branchIn(head);
      return { ...workspace, repo, branch: branch ?? undefined, ...branch === null && { detached: true as const }, ...can };
    });
  }

  async #read(known: Known, folder: string, told: boolean): Promise<void> {
    let { checkout } = known, head = checkout && await headOf(checkout);
    // one that is in none may be made one, and what was one may be gone
    if (head === null || folder !== known.folder || told !== known.told) {
      const found = await checkoutOf(folder);
      // a shell that goes elsewhere moves no row of anybody's list, unless that is in another repository: one closes with all that hang together there
      if (found && (head === null || told || found.repo.id !== checkout!.repo.id)) head = await headOf(checkout = found);
    }
    Object.assign(known, { folder, told, checkout, head });
  }
}

/** The checkout `folder` is in, or null outside of any. */
export async function checkoutOf(folder: string): Promise<Checkout | null> {
  // a link into a repository is in that repository, as git sees it
  for (let top = await realpath(folder).catch(() => resolve(folder)); ; top = dirname(top)) {
    // a main checkout has git's folder there; a worktree and a submodule have a file that names it
    for (const named of [null, await namedIn(top)]) {
      const git = named ?? join(top, ".git");
      if (await firstLine(join(git, "HEAD")) === null) continue;
      const common = await firstLine(join(git, "commondir")), own = common === null ? git : resolve(git, common);
      return { top, git: await realpath(git).catch(() => git), named, repo: { id: await realpath(own).catch(() => own), linked: common !== null } };
    }
    if (top === dirname(top)) return null;
  }
}

/** Where a `.git` file leads. Not to another machine: Windows signs in to one that a path names, and the file may be a stranger's. */
async function namedIn(top: string): Promise<string | null> {
  const path = /^gitdir: *(.+)$/.exec(await firstLine(join(top, ".git")) ?? "")?.[1];
  return path && !/^[\\/]{2}/.test(path) ? resolve(top, path) : null;
}

/** What HEAD says in a checkout, or null where it is gone, or something else stands in its folder. */
const headOf = async ({ top, git, named }: Checkout): Promise<string | null> => named === null || await namedIn(top) === named ? firstLine(join(git, "HEAD")) : null;

/** null while HEAD is at a commit of its own; undefined where the repository keeps its branches in another way (reftable), which only git reads. */
const branchIn = (head: string): string | null | undefined => /^[0-9a-f]{40,64}$/.test(head) ? null : /^ref: *refs\/heads\/(?!\.invalid$)(.+)$/.exec(head)?.[1];

/** The first line of a small file, or null where there is none. */
async function firstLine(path: string): Promise<string | null> {
  try {
    const { size } = await stat(path).then((found) => found.isFile() ? found : { size: Infinity });
    return size > 4_096 ? null : (await readFile(path, "utf8")).split(/\r?\n/, 1)[0]!.trim();
  } catch { return null; }
}
