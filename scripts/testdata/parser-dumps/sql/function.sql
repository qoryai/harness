CREATE FUNCTION one() RETURNS int AS $$
BEGIN
  -- body note
  RETURN 1;
END $$ LANGUAGE plpgsql;
