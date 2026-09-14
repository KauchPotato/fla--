import type { Variant } from "./types";
import { parseSymbolOrTuple } from "./tmUtils";

type State = {
    id: string;
    label: string;
    x: number;
    y: number;
    isStart: boolean;
    isReject: boolean;
    isAccept: boolean;
    isHalt: boolean;
};

type Transition = {
    id: string;
    curr_state: string;
    input: string[];
    next_state: string;
    output: string[];
    direction: string[];
};

export default function turingParser(rawCode: string) {
    let inputAlpha: string[] = [];
    let tapeAlpha: string[] = [];
    let tapeBlank: string = "";
    let variant: Variant = "single-tape";
    let tapecount = 1;
    let states: State[] = [];
    let transitions: Transition[] = [];

    let hasAlpha = false;
    let hasBlank = false;
    let hasTests = false;
    let hasStates = false;
    let hasAccept = false;
    let hasReject = false;
    let hasInit = false;
    let hasHalt = false;

    // split into lines
    let lineSplitCode: string[] = lineSplit(rawCode);

    for (let i = 0; i < lineSplitCode.length; i++) {
        if (lineSplitCode[i] == "#tests") {
            // we dont have test cases yet. do nothing.
            hasTests = true;
            break;
        } else {
            let cline = lineSplitCode[i].trim();
            if (cline === "") continue;
            let [func, argsStr] = getFunc(cline);

            if (func == "ERROR!") {
                console.log("invalid function at line" + i);
                return;
            } else {
                let args = argsSplit(argsStr).map((s) => s.trim());

                if (func.toLowerCase() == "setalpha") {
                    inputAlpha = setAlpha(args);
                    hasAlpha = true;
                } else if (func.toLowerCase() == "setblank") {
                    // ensure only 1 arg
                    tapeBlank = args[0];
                    hasBlank = true;
                } else if (func.toLowerCase() == "setvariant") {
                    variant = args[0] as Variant;
                } else if (func.toLowerCase() == "settapecount") {
                    tapecount = parseInt(args[0], 10) || 1;
                } else if (func.toLowerCase() == "makestates") {
                    states = makeStates(args);
                    hasStates = true;
                } else if (func.toLowerCase() == "makeinit") {
                    states = setInit(args[0], states);
                    hasInit = true;
                } else if (func.toLowerCase() == "makeaccept") {
                    states = setAccept(args[0], states);
                    hasAccept = true;

                    // come back and ensure there is only one of the following
                } else if (func.toLowerCase() == "makereject") {
                    states = setReject(args[0], states);
                    hasReject = true;
                } else if (func.toLowerCase() == "makehalt") {
                    states = setHalt(args[0], states);
                    hasHalt = true;
                } else if (func.toLowerCase() == "maketransitions") {
                    transitions = makeTransitions(
                        args,
                        tapecount
                    );
                    hasAlpha = true;
                }
            }
        }
    }
    return assembleTM(
    states,
    inputAlpha,
    tapeAlpha,
    tapeBlank,
    transitions,
    variant,
    tapecount
);
}

function lineSplit(rawCode: string) {
    const lines = rawCode.split(";");
    return lines;
}

function argsSplit(argsStr: string) {
    const args = argsStr.split(",");
    return args;
}

function getFunc(cline: string) {
    let buffer = "";
    let valbuffer = "";
    let position = 0;

    while (position < cline.length && cline[position] != "(") {
        buffer += cline[position];
        position++;
    }

    if (position === cline.length) {
        return ["ERROR!", ""];
    } else {
        position++;

        while (position < cline.length && cline[position] != ")") {
            valbuffer += cline[position];
            position++;
        }
    }

    return [buffer, valbuffer];
}

function setAlpha(args: string[]) {
    // check args to ensure no invalid symbols are there

    let inputAlpha = args;

    return inputAlpha;
}

function makeStates(args: string[]) {
    const states: State[] = [];
    let i = 0;

    for (const arg of args.map((a) => a.trim())) {
        states.push({
            id: i.toString(),
            label: arg,
            x: 0,
            y: 0,
            isStart: false,
            isReject: false,
            isAccept: false,
            isHalt: false
        });

        i++;
    }

    return states;
}

function setAccept(arg: string, states: State[]) {
    const state = states.find(state => state.label === arg);
    if (state) state.isAccept = true;

    return states;
}

function setReject(arg: string, states: State[]) {
    const state = states.find(state => state.label === arg);
    if (state) state.isReject = true;

    return states;
}

function setInit(arg: string, states: State[]) {
    const state = states.find(state => state.label === arg);
    if (state) state.isStart = true;

    return states;
}

function setHalt(arg: string, states: State[]) {
    const state = states.find(state => state.label === arg);
    if (state) state.isHalt = true;

    return states;
}

function makeTransitions(args: string[], tapeCount: number): Transition[] {
    let transitions: Transition[] = [];
    let i = 0;
    for (const arg of args.map((a) => a.trim())) {
        const [curr, next] = arg.split("->");

        // Parse curr: "q0/symbol" or "q0/(sym1,sym2)" for multi-tape
        const slashIdx = curr.indexOf("/");
        const q0 = curr.substring(0, slashIdx);
        const inputStr = curr.substring(slashIdx + 1);
        const input = parseSymbolOrTuple(inputStr);

        // Parse next: "q1/symbol/dir" or "q1/(sym1,sym2)/(dir1,dir2)"
        const parts = next.split("/");
        const q1 = parts[0];
        const output = parseSymbolOrTuple(parts[1] || "_");
        const direction = parseSymbolOrTuple(parts[2] || "S");

        // Ensure arrays match tapeCount
        while (input.length < tapeCount) input.push("_");
        while (output.length < tapeCount) output.push("_");
        while (direction.length < tapeCount) direction.push("S");
        if (input.length > tapeCount) input.length = tapeCount;
        if (output.length > tapeCount) output.length = tapeCount;
        if (direction.length > tapeCount) direction.length = tapeCount;

        transitions.push({
            id: i.toString(),
            curr_state: q0,
            input,
            next_state: q1,
            output,
            direction
        });
        i++;
    }

    return transitions;
}

function assembleTM(
    states: State[],
    inputAlpha: string[],
    tapeAlpha: string[],
    tapeBlank: string,
    transitions: Transition[],
    variant: Variant,
    tapecount: number
) {
    return {
        TM: {
            states: states,
            transitions: transitions,
            inputAlphabet: inputAlpha,
            tapeAlphabet: tapeAlpha,
            blank: tapeBlank,
            variant: variant,
            tapeCount: tapecount
        }
    };
}
