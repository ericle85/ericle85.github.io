import type { Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { TextSelection, type Transaction } from "@tiptap/pm/state";
import { ReplaceAroundStep, ReplaceStep } from "@tiptap/pm/transform";

function insertedPosition(tr: Transaction, node: PMNode): number {
    const step = tr.steps.at(-1);
    if (!(step instanceof ReplaceStep || step instanceof ReplaceAroundStep)) {
        return -1;
    }
    let position = -1;
    tr.doc.nodesBetween(step.from, step.getMap().map(step.to), (child, pos) => {
        if (child === node) {
            position = pos;
        }
        return position === -1;
    });
    return position;
}

function placeCaret(tr: Transaction, after: number, paragraph: PMNode): void {
    if (!tr.doc.nodeAt(after)?.isTextblock) {
        tr.insert(after, paragraph);
    }
    const { parent } = tr.doc.resolve(after);
    if (
        parent.type.name === "listItem" &&
        parent.firstChild?.type.name === "subpage" &&
        parent.childCount === 2 &&
        parent.lastChild?.type === paragraph.type &&
        parent.lastChild.content.size === 0
    ) {
        tr.replaceWith(after, after + parent.lastChild.nodeSize, parent.type.create(null, paragraph));
    }
    tr.setSelection(TextSelection.near(tr.doc.resolve(after + 1)));
}

function insertSubpageLink(editor: Editor, slug: string): void {
    const node = editor.schema.nodes.subpage!.create({ slug });
    editor
        .chain()
        .focus()
        .insertContent(node)
        .command(({ tr }) => {
            const pos = insertedPosition(tr, node);
            if (pos !== -1) {
                placeCaret(tr, pos + node.nodeSize, editor.schema.nodes.paragraph!.create());
            }
            return true;
        })
        .run();
}

export { insertSubpageLink };
