package snapshot

import (
	"context"
	"database/sql/driver"
	"errors"
	"io"

	"modernc.org/sqlite"
)

type readConnector struct {
	driver.Connector
	authorizer sqlite.AuthorizerFn
}

func (c *readConnector) Connect(ctx context.Context) (driver.Conn, error) {
	conn, err := c.Connector.Connect(ctx)
	if err != nil {
		return nil, err
	}
	if err := protect(ctx, conn, c.authorizer); err != nil {
		conn.Close()
		return nil, err
	}
	return conn, nil
}

func protect(ctx context.Context, conn driver.Conn, authorizer sqlite.AuthorizerFn) error {
	queryer, ok := conn.(driver.QueryerContext)
	if !ok {
		return errors.New("SQLite driver has no context-aware query interface")
	}
	rows, err := queryer.QueryContext(ctx, "PRAGMA query_only", nil)
	if err != nil {
		return err
	}
	var value [1]driver.Value
	err = rows.Next(value[:])
	rows.Close()
	if err != nil && err != io.EOF {
		return err
	}
	if value[0] != int64(1) {
		return errors.New("SQLite query_only is not enabled")
	}
	registerer, ok := conn.(sqlite.AuthorizerRegisterer)
	if !ok {
		return errors.New("SQLite driver has no authorizer")
	}
	return registerer.RegisterAuthorizer(authorizer)
}
