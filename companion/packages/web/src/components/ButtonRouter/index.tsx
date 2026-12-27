import React from "react";
import { Button } from "ui/Primitives";
import { Anchor } from "ui/Controls";
import { Link, useParams, useHistory } from "react-router-dom";
import classnames from "classnames";
export default function ButtonRouter({
  to,
  isPlain,
  replace = false,
  className,
  dataTestId,
  isLink,
  isHtmlLink,
  withOrganization,
  notification,
  ...other
}: any) {
  const history = useHistory();
  const { organization } = useParams();
  const navigate = replace ? history.replace : history.push;
  const toCalc =
    withOrganization && to?.pathname
      ? { ...to, pathname: `/${organization}${to.pathname}` }
      : withOrganization
      ? `/${organization}${to.pathname ? to.pathname : to}`
      : to;

  if (isHtmlLink) {
    const linkClasses = classnames("ui-link", className);

    return (
      <Anchor
        type="link"
        className={linkClasses}
        href={history.createHref(
          typeof toCalc === "string" ? { pathname: toCalc } : toCalc
        )}
        {...other}
      />
    );
  }

  if (isPlain) {
    return (
      <Link
        replace={replace}
        to={toCalc}
        className={classnames("ui-link", className)}
        data-testid={dataTestId}
        {...other}
      />
    );
  }
  if (isLink) {
    return (
      <Button
        kind={notification ? "secondary" : undefined}
        type="link"
        data-testid={dataTestId}
        href={history.createHref(
          typeof toCalc === "string" ? { pathname: toCalc } : toCalc
        )}
        onClick={(e) => {
          if (
            e.metaKey ||
            e.ctrlKey ||
            e.shiftKey ||
            e.altKey ||
            e.button !== 0
          )
            return;
          e.preventDefault();
          navigate(toCalc);
        }}
        className={className}
        {...other}
      />
    );
  }
  return (
    <Button
      kind={notification ? "secondary" : undefined}
      data-testid={dataTestId}
      type="button"
      onClick={() => navigate(toCalc)}
      className={className}
      {...other}
    />
  );
}
