package com.example.values;

import org.osgi.service.component.annotations.Component;

import com.touchuiplus.contexts.TransformContext;
import com.touchuiplus.contexts.ValueTransform;

/** ${page:title|slug}: "Our Story!" becomes "our-story". Works on the values of every context. */
@Component(service = ValueTransform.class)
public class SlugTransform implements ValueTransform {

    @Override
    public String name() {
        return "slug";
    }

    @Override
    public String title() {
        return "Slug";
    }

    @Override
    public String description() {
        return "lower-case-with-dashes";
    }

    @Override
    public String apply(String value, String argument, TransformContext context) {
        return value.toLowerCase(context.locale()).replaceAll("[^\\p{L}\\p{N}]+", "-").replaceAll("^-|-$", "");
    }
}
