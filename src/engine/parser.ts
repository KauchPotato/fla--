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
    input: string;
    next_state: string;
    output: string;
    direction: string;
};

export default function turingParser(rawCode: string) {
    let inputAlpha: string[] = [];
    let tapeAlpha: string[] = [];
    let tapeBlank: string = "";
    let variant: string = "";
    let tapecount = 1;
    let states: State[] = [];
    let transitions:Transition[] = [];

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
                        args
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
    transitions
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
    let state = states.find(state => state.label === arg);
    state.isAccept = true;

    return states;
}

function setReject(arg: string, states: State[]) {
    let state = states.find(state => state.label === arg);
    state.isReject = true;

    return states;
}

function setInit(arg: string, states: State[]) {
    let state = states.find(state => state.label === arg);
    state.isStart = true;

    return states;
}

function setHalt(arg: string, states: State[]) {
    let state = states.find(state => state.label === arg);
    state.isHalt = true;

    return states;
}

function makeTransitions(args: string[]): Transition[] {
    let transitions: Transition[] = [];
    let i=0;
    for (const arg of args.map((a) => a.trim())) {
        const [curr, next] = arg.split("->");

        const [q0, s0] = curr.split("/");
        const [q1, s1, dir] = next.split("/");

        // add validation to check if q0,q1 are valid, s0 and s1 are valid
        
        transitions.push({
            id: i.toString(),
            curr_state: q0,
            input: s0,
            next_state: q1,
            output: s1,
            direction: dir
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
    transitions: Transition[]
) {
    return {
        TM: {
            states: states,
            transitions: transitions,
            inputAlphabet: inputAlpha,
            tapeAlphabet: tapeAlpha,
            blank: tapeBlank
        }
    };
}