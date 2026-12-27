import { Form } from "ui";
import React from "react";
import { useSettingsContent } from "../SettingsContentContext";

export const FormContent = ({ children }: any) => {
  const {
    handleSubmit,
    onSubmit,
    hideForm,
    className,
    notification,
    formRef,
    formNotification,
    formClasses,
  } = useSettingsContent();
  if (handleSubmit && onSubmit)
    return (
      <Form
        className={className}
        hidden={hideForm}
        onSubmit={handleSubmit(onSubmit)}
        id="settings-form"
        ref={formRef}
      >
        {notification}
        {formNotification}
        <div className={formClasses}>{children}</div>
      </Form>
    );
  return <div className={className}>{children}</div>;
};
