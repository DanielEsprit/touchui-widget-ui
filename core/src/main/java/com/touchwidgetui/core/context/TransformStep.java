package com.touchwidgetui.core.context;

/** One transform of a reference's chain: <code>|name</code> or <code>|name:argument</code>. */
public final class TransformStep {

    private final String name;
    private final String argument;

    public TransformStep(String name, String argument) {
        if (name == null || !ContextReferences.TRANSFORM_NAME.matcher(name).matches()) {
            throw new IllegalArgumentException("Not a transform name: " + name);
        }
        if (argument != null && !ContextReferences.TRANSFORM_ARGUMENT.matcher(argument).matches()) {
            throw new IllegalArgumentException("A transform argument cannot hold {, }, $ or |: " + argument);
        }
        this.name = name;
        this.argument = argument;
    }

    private TransformStep(String name, String argument, boolean unchecked) {
        this.name = name;
        this.argument = argument;
    }

    /** An argument that was unescaped: it may hold what a written one cannot. */
    static TransformStep unchecked(String name, String argument) {
        return new TransformStep(name, argument, true);
    }

    public String name() {
        return name;
    }

    /** The argument, or null when there is none. */
    public String argument() {
        return argument;
    }

    @Override
    public String toString() {
        return "|" + name + (argument == null ? "" : ":" + argument);
    }
}
